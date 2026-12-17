package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.audit.AuditLog;
import com.amnex.sarjan.sdf.source.SourceRepository.Kind;
import com.amnex.sarjan.sdf.source.SourceRepository.Source;
import com.amnex.sarjan.sdf.source.SourceRepository.Status;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
class SourceService {

    record Detail(Source source, Schema schema) {}

    private static final int MAX_TABLES = 20;

    private final SourceRepository sources;
    private final FileStorage files;
    private final AuditLog audit;

    SourceService(SourceRepository sources, FileStorage files, AuditLog audit) {
        this.sources = sources;
        this.files = files;
        this.audit = audit;
    }

    List<Source> list() {
        return sources.findAll();
    }

    @Transactional(readOnly = true)
    public Detail get(UUID id) {
        return new Detail(sources.find(id).orElseThrow(SourceService::notFound), sources.schema(id));
    }

    @Transactional(rollbackFor = Exception.class)
    public Detail registerSample(String name, String description, List<MultipartFile> uploads, String user) throws IOException {
        var byTable = byTableName(uploads);
        var profiles = new ArrayList<TableProfile>();
        for (var entry : byTable.entrySet()) profiles.add(TableProfile.read(entry.getKey(), entry.getValue().getInputStream()));
        var found = SchemaDiscovery.discover(profiles);

        var id = insert(name, description, Kind.SAMPLE, user, found.warnings());
        var folder = "sources/" + id;
        try {
            var keys = new HashMap<String, String>();
            for (var entry : byTable.entrySet()) {
                var key = folder + "/" + entry.getKey() + ".csv";
                try (var content = entry.getValue().getInputStream()) {
                    files.save(key, content);
                }
                keys.put(entry.getKey(), key);
            }
            sources.replaceSchema(id, found.schema(), keys);
            audit.record(user, "SOURCE_REGISTERED", "source", id, Map.of("name", name, "kind", "SAMPLE"));
            return get(id);
        } catch (IOException | RuntimeException e) {
            files.deleteFolder(folder);
            throw e;
        }
    }

    @Transactional
    public Detail registerSchema(String name, String description, Schema schema, String user) {
        rejectIfAny(SchemaRules.check(schema));
        var id = insert(name, description, Kind.SCHEMA_ONLY, user, missingKeys(schema));
        sources.replaceSchema(id, schema, Map.of());
        audit.record(user, "SOURCE_REGISTERED", "source", id, Map.of("name", name, "kind", "SCHEMA_ONLY"));
        return get(id);
    }

    /** Lets the person who registered a source correct what was detected, until it is decided. */
    @Transactional(rollbackFor = Exception.class)
    public Detail updateSchema(UUID id, Schema schema, String user) throws IOException {
        var source = pending(id);
        if (!source.createdBy().equals(user))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the person who registered this source can change it");
        rejectIfAny(SchemaRules.check(schema));
        var warnings = missingKeys(schema);
        var keys = sources.storageKeys(id);
        if (source.kind() == Kind.SAMPLE) {
            var profiles = new HashMap<String, TableProfile>();
            for (var entry : keys.entrySet()) profiles.put(entry.getKey(), TableProfile.read(entry.getKey(), files.open(entry.getValue())));
            rejectIfAny(SampleCheck.problems(schema, profiles));
            warnings.addAll(SampleCheck.unmarkedPersonalColumns(schema, profiles));
            schema = SampleCheck.withRealRowCounts(schema, profiles);
        }
        sources.replaceSchema(id, schema, keys);
        sources.setWarnings(id, warnings);
        audit.record(user, "SOURCE_SCHEMA_CHANGED", "source", id, Map.of("warnings", warnings));
        return get(id);
    }

    @Transactional
    public Detail decide(UUID id, boolean approve, String note, String user) {
        var source = pending(id);
        if (source.createdBy().equals(user))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot decide on a source you registered");
        if (!approve && note.isBlank()) throw badRequest("Give a reason when rejecting a source");
        sources.decide(id, approve ? Status.APPROVED : Status.REJECTED, user, note);
        audit.record(user, approve ? "SOURCE_APPROVED" : "SOURCE_REJECTED", "source", id, Map.of("note", note));
        return get(id);
    }

    private Source pending(UUID id) {
        var source = sources.findForUpdate(id).orElseThrow(SourceService::notFound);
        if (source.status() != Status.PENDING)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This source has already been decided");
        return source;
    }

    private UUID insert(String name, String description, Kind kind, String user, List<String> warnings) {
        try {
            return sources.insert(name, description, kind, user, warnings);
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A source named " + name + " already exists");
        }
    }

    /** "Beneficiary List.csv" becomes table beneficiary_list, which is also safe as a file name. */
    private static Map<String, MultipartFile> byTableName(List<MultipartFile> uploads) {
        if (uploads.size() > MAX_TABLES) throw badRequest("Upload at most " + MAX_TABLES + " files");
        var result = new LinkedHashMap<String, MultipartFile>();
        for (var upload : uploads) {
            var file = upload.getOriginalFilename() == null ? "" : upload.getOriginalFilename().toLowerCase(Locale.ROOT);
            if (!file.endsWith(".csv")) throw badRequest("Only .csv files are accepted");
            var base = file.substring(Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1, file.length() - 4);
            var table = base.replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
            if (table.isEmpty() || Character.isDigit(table.charAt(0))) table = "t_" + table;
            if (table.length() > 63) throw badRequest("A file name is too long: use at most 60 characters");
            if (result.put(table, upload) != null) throw badRequest("Two files would both become table " + table);
        }
        return result;
    }

    private static List<String> missingKeys(Schema schema) {
        var warnings = new ArrayList<String>();
        for (var table : schema.tables()) {
            if (table.columns().stream().noneMatch(Schema.Column::primaryKey)) warnings.add(table.name() + ": no primary key");
        }
        return warnings;
    }

    private static void rejectIfAny(List<String> problems) {
        if (!problems.isEmpty()) throw badRequest(String.join(". ", problems));
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Source not found");
    }
}
