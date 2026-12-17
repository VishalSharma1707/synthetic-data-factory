package com.amnex.sarjan.sdf.release;

import com.amnex.sarjan.sdf.release.DatasetRepository.Dataset;
import com.amnex.sarjan.sdf.release.DatasetRepository.Report;
import com.amnex.sarjan.sdf.release.DatasetRepository.Status;
import com.amnex.sarjan.sdf.release.DatasetService.Detail;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** DOM-06: release approval and the catalogue of published datasets. */
@RestController
@RequestMapping("/api/v1/datasets")
class DatasetController {

    private static final String ANY_ROLE = "hasAnyRole('DATA_REQUESTER', 'DATA_OWNER', 'PRIVACY_OFFICER')";

    record Submission(@NotBlank @Size(max = 100) String name, @NotBlank @Size(max = 1000) String description) {}

    record Decision(@NotNull Boolean approve, @Size(max = 1000) String note) {}

    private final DatasetService service;

    DatasetController(DatasetService service) {
        this.service = service;
    }

    /** The catalogue by default; status=SUBMITTED lists what is waiting for a decision. */
    @GetMapping
    @PreAuthorize(ANY_ROLE)
    List<Dataset> list(@RequestParam(defaultValue = "PUBLISHED") Status status) {
        return service.list(status);
    }

    @GetMapping("/{id}")
    @PreAuthorize(ANY_ROLE)
    Detail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @GetMapping("/{id}/reports")
    @PreAuthorize(ANY_ROLE)
    List<Report> reports(@PathVariable UUID id) {
        return service.reports(id);
    }

    @PostMapping("/{id}/submission")
    @PreAuthorize("hasRole('DATA_REQUESTER')")
    Detail submit(@PathVariable UUID id, @RequestBody @Valid Submission submission, Authentication user) {
        return service.submit(id, submission.name.strip(), submission.description.strip(), user.getName());
    }

    @PostMapping("/{id}/decision")
    @PreAuthorize("hasRole('PRIVACY_OFFICER')")
    Detail decide(@PathVariable UUID id, @RequestBody @Valid Decision decision, Authentication user) {
        return service.decide(id, decision.approve, decision.note == null ? "" : decision.note.strip(), user.getName());
    }

    @GetMapping("/{id}/download")
    @PreAuthorize(ANY_ROLE)
    ResponseEntity<Resource> download(@PathVariable UUID id, Authentication user) {
        var download = service.download(id, user.getName());
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(download.fileName()).build().toString())
                .body(new FileSystemResource(download.file()));
    }
}
