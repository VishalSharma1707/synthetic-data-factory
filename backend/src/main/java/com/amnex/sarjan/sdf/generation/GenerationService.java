package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.audit.AuditLog;
import com.amnex.sarjan.sdf.generation.AiClient.Evaluation;
import com.amnex.sarjan.sdf.generation.GenerationRepository.Job;
import com.amnex.sarjan.sdf.source.ApprovedSources;
import com.amnex.sarjan.sdf.source.OutputCheck;
import com.amnex.sarjan.sdf.source.Schema;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.apache.commons.csv.CSVFormat;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.zip.ZipFile;

@Service
class GenerationService {

    static final int MAX_ROWS_PER_TABLE = 500_000;
    static final int MAX_ROWS_TOTAL = 1_000_000;
    private static final int PREVIEW_ROWS = 20;

    record Preview(String table, List<String> columns, List<List<String>> rows) {}

    private final GenerationRepository jobs;
    private final ApprovedSources sources;
    private final FileStorage files;
    private final AuditLog audit;

    GenerationService(GenerationRepository jobs, ApprovedSources sources, FileStorage files, AuditLog audit) {
        this.jobs = jobs;
        this.sources = sources;
        this.files = files;
        this.audit = audit;
    }

    List<Job> list() {
        return jobs.findAll();
    }

    Job get(UUID id) {
        return jobs.find(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Job not found"));
    }

    @Transactional
    public Job request(UUID sourceId, Map<String, Integer> rowCounts, long seed, String user) {
        var source = sources.get(sourceId);
        checkRowCounts(source.schema(), rowCounts);
        var id = jobs.insert(sourceId, source.mode(), rowCounts, seed, user);
        audit.record(user, "GENERATION_REQUESTED", "generation_job", id, Map.of("source", sourceId, "mode", source.mode(), "rowCounts", rowCounts, "seed", seed));
        return get(id);
    }

    /** First rows of each table, so people can see what they made without taking a copy before release. */
    List<Preview> preview(UUID jobId) throws IOException {
        var job = get(jobId);
        if (job.datasetId() == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "This job has no dataset");
        var result = new ArrayList<Preview>();
        try (var zip = new ZipFile(files.path(storageKey(jobId)).toFile())) {
            for (var entry : zip.stream().toList()) {
                try (var csv = CSVFormat.RFC4180.parse(new InputStreamReader(zip.getInputStream(entry), StandardCharsets.UTF_8))) {
                    var rows = csv.stream().limit(PREVIEW_ROWS + 1L).map(r -> r.stream().toList()).toList();
                    result.add(new Preview(entry.getName().replace(".csv", ""), rows.getFirst(), rows.subList(1, rows.size())));
                }
            }
        }
        return result;
    }

    @Transactional
    public void succeed(Job job, OutputCheck.Result checks, Evaluation evaluation) {
        var dataset = jobs.succeed(job, storageKey(job.id()), checks);
        audit.record(job.requestedBy(), "DATASET_GENERATED", "generation_job", job.id(), Map.of("rows", checks.rows()));
        if (evaluation == null) return;
        jobs.addReport(dataset, "UTILITY", evaluation.utility());
        jobs.addReport(dataset, "PRIVACY", evaluation.privacy());
        audit.record(job.requestedBy(), "DATASET_EVALUATED", "dataset", dataset,
                Map.of("utilityPassed", evaluation.utility().passed(), "privacyPassed", evaluation.privacy().passed()));
    }

    @Transactional
    public void fail(Job job, String error) {
        jobs.fail(job.id(), error);
        audit.record(job.requestedBy(), "GENERATION_FAILED", "generation_job", job.id(), Map.of("error", error));
    }

    static String folder(UUID jobId) {
        return "datasets/" + jobId;
    }

    static String storageKey(UUID jobId) {
        return folder(jobId) + "/dataset.zip";
    }

    static void checkRowCounts(Schema schema, Map<String, Integer> rowCounts) {
        var tables = schema.tables().stream().map(Schema.Table::name).collect(Collectors.toSet());
        if (!rowCounts.keySet().equals(tables)) throw badRequest("Give a row count for each table: " + String.join(", ", tables));
        rowCounts.forEach((table, count) -> {
            if (count == null || count < 1 || count > MAX_ROWS_PER_TABLE)
                throw badRequest(table + " needs between 1 and " + MAX_ROWS_PER_TABLE + " rows");
        });
        if (rowCounts.values().stream().mapToLong(Integer::longValue).sum() > MAX_ROWS_TOTAL)
            throw badRequest("Ask for at most " + MAX_ROWS_TOTAL + " rows in total");
    }

    private static ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
