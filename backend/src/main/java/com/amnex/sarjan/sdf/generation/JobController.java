package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.generation.GenerationRepository.Job;
import com.amnex.sarjan.sdf.generation.GenerationService.Preview;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/** DOM-02: ask for synthetic data and follow its progress. */
@RestController
@RequestMapping("/api/v1/jobs")
class JobController {

    private static final String ANY_ROLE = "hasAnyRole('DATA_REQUESTER', 'DATA_OWNER', 'PRIVACY_OFFICER')";

    /** @param seed leave out for a random one; give one to repeat an earlier result exactly */
    record JobRequest(@NotNull UUID sourceId, @NotEmpty Map<String, Integer> rowCounts, Integer seed) {}

    private final GenerationService service;

    JobController(GenerationService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize(ANY_ROLE)
    List<Job> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @PreAuthorize(ANY_ROLE)
    Job get(@PathVariable UUID id) {
        return service.get(id);
    }

    @GetMapping("/{id}/preview")
    @PreAuthorize(ANY_ROLE)
    List<Preview> preview(@PathVariable UUID id) throws IOException {
        return service.preview(id);
    }

    @PostMapping
    @PreAuthorize("hasRole('DATA_REQUESTER')")
    @ResponseStatus(HttpStatus.ACCEPTED)
    Job request(@RequestBody @Valid JobRequest request, Authentication user) {
        long seed = request.seed != null ? request.seed : ThreadLocalRandom.current().nextInt(1, Integer.MAX_VALUE);
        return service.request(request.sourceId, request.rowCounts, seed, user.getName());
    }
}
