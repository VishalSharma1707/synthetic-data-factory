package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Who may do what. Each role gets exactly its own actions. */
@WebMvcTest(SourceController.class)
@Import(SecurityConfig.class)
class SourceControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean SourceService service;
    @MockitoBean JwtDecoder decoder;

    @ParameterizedTest
    @CsvSource({"DATA_REQUESTER,201,403,200", "DATA_OWNER,403,200,200", "PRIVACY_OFFICER,403,403,200", "NO_ROLE,403,403,403"})
    void rolesAreEnforced(String role, int register, int decide, int view) throws Exception {
        var user = jwt().authorities(new SimpleGrantedAuthority("ROLE_" + role));
        mvc.perform(multipart("/api/v1/sources/sample").file(new MockMultipartFile("files", "a.csv", "text/csv", "id\n1\n".getBytes()))
                .param("name", "x").with(user)).andExpect(status().is(register));
        mvc.perform(post("/api/v1/sources/{id}/decision", UUID.randomUUID()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"approve\":true}").with(user)).andExpect(status().is(decide));
        mvc.perform(get("/api/v1/sources").with(user)).andExpect(status().is(view));
    }

    @Test
    void optionalColumnFieldsMayBeLeftOut() throws Exception {
        mvc.perform(post("/api/v1/sources/schema").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"x\",\"schema\":{\"tables\":[{\"name\":\"a\",\"columns\":[{\"name\":\"id\",\"dataType\":\"INTEGER\"}]}]}}")
                .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_DATA_REQUESTER")))).andExpect(status().isCreated());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "{\"name\":\"x\",\"schema\":{\"tables\":[]}}",
            "{\"name\":\"x\",\"schema\":{\"tables\":[{\"name\":\"a\",\"columns\":[{\"name\":\"id\",\"dataType\":\"WRONG\"}]}]}}"})
    void badSchemaRequestsAreRejected(String body) throws Exception {
        mvc.perform(post("/api/v1/sources/schema").contentType(MediaType.APPLICATION_JSON).content(body)
                .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_DATA_REQUESTER")))).andExpect(status().isBadRequest());
    }
}
