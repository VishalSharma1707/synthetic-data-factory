package com.amnex.sarjan.sdf.release;

import com.amnex.sarjan.sdf.audit.AuditLog;
import com.amnex.sarjan.sdf.release.DatasetRepository.Dataset;
import com.amnex.sarjan.sdf.release.DatasetRepository.Report;
import com.amnex.sarjan.sdf.release.DatasetRepository.Status;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/** DRAFT -> SUBMITTED by its creator -> PUBLISHED or REJECTED by a Privacy Officer. There is no way back. */
@Service
class DatasetService {

    /** @param blockers why it cannot be released yet; empty when it can */
    record Detail(Dataset dataset, List<String> blockers) {}

    record Download(Path file, String fileName) {}

    private final DatasetRepository datasets;
    private final FileStorage files;
    private final AuditLog audit;

    DatasetService(DatasetRepository datasets, FileStorage files, AuditLog audit) {
        this.datasets = datasets;
        this.files = files;
        this.audit = audit;
    }

    List<Dataset> list(Status status) {
        return datasets.findByStatus(status);
    }

    Detail get(UUID id) {
        var dataset = datasets.find(id).orElseThrow(DatasetService::notFound);
        return new Detail(dataset, ReleaseRules.blockers(dataset));
    }

    List<Report> reports(UUID id) {
        if (datasets.find(id).isEmpty()) throw notFound();
        return datasets.reports(id);
    }

    @Transactional
    public Detail submit(UUID id, String name, String description, String user) {
        var dataset = locked(id, Status.DRAFT, "This dataset has already been submitted");
        if (!dataset.createdBy().equals(user))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the person who generated this dataset can submit it");
        rejectIfBlocked(dataset);
        datasets.submit(id, name, description);
        audit.record(user, "DATASET_SUBMITTED", "dataset", id, Map.of("name", name));
        return get(id);
    }

    @Transactional
    public Detail decide(UUID id, boolean approve, String note, String user) {
        var dataset = locked(id, Status.SUBMITTED, "This dataset is not waiting for a decision");
        if (dataset.createdBy().equals(user))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot decide on a dataset you generated");
        if (approve) rejectIfBlocked(dataset);
        else if (note.isBlank())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Give a reason when rejecting a dataset");
        datasets.decide(id, approve ? Status.PUBLISHED : Status.REJECTED, user, note);
        audit.record(user, approve ? "DATASET_PUBLISHED" : "DATASET_REJECTED", "dataset", id, Map.of("note", note));
        return get(id);
    }

    @Transactional
    public Download download(UUID id, String user) {
        var dataset = datasets.find(id).orElseThrow(DatasetService::notFound);
        if (dataset.status() != Status.PUBLISHED)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This dataset has not been released");
        audit.record(user, "DATASET_DOWNLOADED", "dataset", id, Map.of());
        return new Download(files.path(datasets.storageKey(id)), fileName(dataset.name()));
    }

    static String fileName(String name) {
        var safe = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        return (safe.isEmpty() ? "dataset" : safe) + ".zip";
    }

    private Dataset locked(UUID id, Status expected, String otherwise) {
        var dataset = datasets.findForUpdate(id).orElseThrow(DatasetService::notFound);
        if (dataset.status() != expected) throw new ResponseStatusException(HttpStatus.CONFLICT, otherwise);
        return dataset;
    }

    private static void rejectIfBlocked(Dataset dataset) {
        var blockers = ReleaseRules.blockers(dataset);
        if (!blockers.isEmpty())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This dataset cannot be released. " + String.join(". ", blockers));
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Dataset not found");
    }
}
