package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.generation.AiClient.AiException;
import com.amnex.sarjan.sdf.generation.GenerationRepository.Job;
import com.amnex.sarjan.sdf.source.ApprovedSources;
import com.amnex.sarjan.sdf.source.OutputCheck;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.UUID;

/** Runs queued jobs one at a time, outside any web request. A dataset exists only if every check passed. */
@Component
class JobWorker {

    private static final Logger log = LoggerFactory.getLogger(JobWorker.class);

    private final GenerationRepository jobs;
    private final GenerationService service;
    private final ApprovedSources sources;
    private final AiClient ai;
    private final FileStorage files;

    JobWorker(GenerationRepository jobs, GenerationService service, ApprovedSources sources, AiClient ai, FileStorage files) {
        this.jobs = jobs;
        this.service = service;
        this.sources = sources;
        this.ai = ai;
        this.files = files;
    }

    // Assumes one backend instance; with more, this would fail jobs another instance is still running.
    @EventListener(ApplicationReadyEvent.class)
    void cleanUpAfterRestart() {
        int count = jobs.failInterrupted();
        if (count > 0) log.warn("Marked {} interrupted generation jobs as failed", count);
    }

    @Scheduled(fixedDelay = 1000, initialDelay = 3000)
    void runNext() {
        jobs.claimNext().ifPresent(this::run);
    }

    void run(UUID id) {
        var job = service.get(id);
        try {
            generate(job);
        } catch (AiException e) {
            log.warn("Job {} failed: {}", id, e.getMessage());
            discard(job, e.getMessage());
        } catch (Exception e) {
            log.error("Job {} failed", id, e);
            discard(job, "Something went wrong while generating. The details are in the server log.");
        }
    }

    private void generate(Job job) throws IOException {
        var schema = sources.schemaForRules(job.sourceId());
        var zip = ai.generateFromRules(new AiClient.GenerateRequest(schema, job.rowCounts(), job.seed()));
        var key = GenerationService.storageKey(job.id());
        files.save(key, new ByteArrayInputStream(zip));
        var checks = OutputCheck.check(files.path(key), schema, job.rowCounts());
        if (checks.problems().isEmpty()) service.succeed(job, checks);
        else discard(job, "The generated data broke its own rules, so it was discarded. " + String.join(". ", checks.problems()));
    }

    private void discard(Job job, String error) {
        try {
            files.deleteFolder(GenerationService.folder(job.id()));
        } catch (IOException e) {
            log.error("Could not delete files of failed job {}", job.id(), e);
        }
        service.fail(job, error);
    }
}
