package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.SourceRepository.Status;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;
import java.util.UUID;

/** The only way other modules read a source: it must be approved first. */
@Component
public class ApprovedSources {

    /** @param sampleFiles storage key of each table's sample; empty for a schema-only source */
    public record ApprovedSource(Schema schema, Map<String, String> sampleFiles) {

        /** A sample is there to be learned from; without one, only the rules can be followed. */
        public String mode() {
            return sampleFiles.isEmpty() ? "RULES" : "MODEL";
        }
    }

    private final SourceRepository sources;

    ApprovedSources(SourceRepository sources) {
        this.sources = sources;
    }

    public ApprovedSource get(UUID sourceId) {
        var source = sources.find(sourceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Source not found"));
        if (source.status() != Status.APPROVED)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This source is not approved, so nothing can be generated from it");
        return new ApprovedSource(sources.schema(sourceId), sources.storageKeys(sourceId));
    }
}
