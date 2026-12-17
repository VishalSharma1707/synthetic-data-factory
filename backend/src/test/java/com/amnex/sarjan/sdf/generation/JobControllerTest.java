package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.SecurityConfig;
import com.amnex.sarjan.sdf.source.Schema;
import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Table;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(JobController.class)
@Import(SecurityConfig.class)
class JobControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean GenerationService service;
    @MockitoBean JwtDecoder decoder;

    @ParameterizedTest
    @CsvSource({"DATA_REQUESTER,202,200", "DATA_OWNER,403,200", "PRIVACY_OFFICER,403,200", "NO_ROLE,403,403"})
    void rolesAreEnforced(String role, int request, int view) throws Exception {
        var user = jwt().authorities(new SimpleGrantedAuthority("ROLE_" + role));
        mvc.perform(post("/api/v1/jobs").contentType(MediaType.APPLICATION_JSON)
                .content("{\"sourceId\":\"" + UUID.randomUUID() + "\",\"rowCounts\":{\"a\":5}}").with(user)).andExpect(status().is(request));
        mvc.perform(get("/api/v1/jobs").with(user)).andExpect(status().is(view));
        mvc.perform(get("/api/v1/jobs/{id}/preview", UUID.randomUUID()).with(user)).andExpect(status().is(view));
    }

    @Test
    void rowCountsMustCoverEveryTableWithinLimits() {
        var column = new Column("id", DataType.INTEGER, false, true, false, null, null);
        var schema = new Schema(List.of(new Table("a", null, List.of(column)), new Table("b", null, List.of(column)),
                new Table("c", null, List.of(column))), List.of());
        assertThatCode(() -> GenerationService.checkRowCounts(schema, Map.of("a", 1, "b", 500_000, "c", 1))).doesNotThrowAnyException();
        for (var bad : List.of(Map.of("a", 1, "b", 1), Map.of("a", 1, "b", 1, "x", 1), Map.of("a", 0, "b", 1, "c", 1),
                Map.of("a", 1, "b", 500_001, "c", 1), Map.of("a", 500_000, "b", 500_000, "c", 1)))
            assertThatThrownBy(() -> GenerationService.checkRowCounts(schema, bad)).isInstanceOf(ResponseStatusException.class);
    }
}
