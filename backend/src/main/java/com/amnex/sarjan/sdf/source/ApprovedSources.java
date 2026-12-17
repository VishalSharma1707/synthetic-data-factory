package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.SourceRepository.Kind;
import com.amnex.sarjan.sdf.source.SourceRepository.Status;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.UUID;

/** The only way other modules read a source: it must be approved first. */
@Component
public class ApprovedSources {

    private final SourceRepository sources;

    ApprovedSources(SourceRepository sources) {
        this.sources = sources;
    }

    public Schema schemaForRules(UUID sourceId) {
        var source = sources.find(sourceId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Source not found"));
        if (source.status() != Status.APPROVED)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This source is not approved, so nothing can be generated from it");
        if (source.kind() != Kind.SCHEMA_ONLY)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Rules-only generation needs a schema-only source");
        return sources.schema(sourceId);
    }
}
