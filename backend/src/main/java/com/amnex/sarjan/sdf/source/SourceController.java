package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.SourceRepository.Source;
import com.amnex.sarjan.sdf.source.SourceService.Detail;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** DOM-01. Sample values never leave the server: responses describe columns, not their contents. */
@RestController
@RequestMapping("/api/v1/sources")
class SourceController {

    private static final String ANY_ROLE = "hasAnyRole('DATA_REQUESTER', 'DATA_OWNER', 'PRIVACY_OFFICER')";
    private static final String REQUESTER = "hasRole('DATA_REQUESTER')";
    private static final String OWNER = "hasRole('DATA_OWNER')";

    record SchemaRequest(@NotBlank @Size(max = 100) String name, @Size(max = 1000) String description,
                         @NotNull @Valid Schema schema) {}

    record Decision(@NotNull Boolean approve, @Size(max = 1000) String note) {}

    private final SourceService service;

    SourceController(SourceService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize(ANY_ROLE)
    List<Source> list() {
        return service.list();
    }

    @GetMapping("/{id}")
    @PreAuthorize(ANY_ROLE)
    Detail get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping(path = "/sample", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(REQUESTER)
    @ResponseStatus(HttpStatus.CREATED)
    Detail registerSample(@RequestParam @NotBlank @Size(max = 100) String name,
                          @RequestParam(defaultValue = "") @Size(max = 1000) String description,
                          @RequestPart("files") @NotEmpty List<MultipartFile> files, Authentication user) throws IOException {
        return service.registerSample(name.strip(), description.strip(), files, user.getName());
    }

    @PostMapping("/schema")
    @PreAuthorize(REQUESTER)
    @ResponseStatus(HttpStatus.CREATED)
    Detail registerSchema(@RequestBody @Valid SchemaRequest request, Authentication user) {
        return service.registerSchema(request.name.strip(), orEmpty(request.description), request.schema, user.getName());
    }

    @PutMapping("/{id}/schema")
    @PreAuthorize(REQUESTER)
    Detail updateSchema(@PathVariable UUID id, @RequestBody @Valid Schema schema, Authentication user) throws IOException {
        return service.updateSchema(id, schema, user.getName());
    }

    @PostMapping("/{id}/decision")
    @PreAuthorize(OWNER)
    Detail decide(@PathVariable UUID id, @RequestBody @Valid Decision decision, Authentication user) {
        return service.decide(id, decision.approve, orEmpty(decision.note), user.getName());
    }

    private static String orEmpty(String value) {
        return value == null ? "" : value.strip();
    }
}
