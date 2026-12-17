package com.amnex.sarjan.sdf.release;

import com.amnex.sarjan.sdf.SecurityConfig;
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

import java.util.UUID;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(DatasetController.class)
@Import(SecurityConfig.class)
class DatasetControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean DatasetService service;
    @MockitoBean JwtDecoder decoder;

    @ParameterizedTest
    @CsvSource({"DATA_REQUESTER,200,403,200", "DATA_OWNER,403,403,200", "PRIVACY_OFFICER,403,200,200", "NO_ROLE,403,403,403"})
    void rolesAreEnforced(String role, int submit, int decide, int view) throws Exception {
        var user = jwt().authorities(new SimpleGrantedAuthority("ROLE_" + role));
        var id = UUID.randomUUID();
        mvc.perform(post("/api/v1/datasets/{id}/submission", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"n\",\"description\":\"d\"}").with(user)).andExpect(status().is(submit));
        mvc.perform(post("/api/v1/datasets/{id}/decision", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"approve\":true}").with(user)).andExpect(status().is(decide));
        mvc.perform(get("/api/v1/datasets").with(user)).andExpect(status().is(view));
        mvc.perform(get("/api/v1/datasets/{id}/reports", id).with(user)).andExpect(status().is(view));
        if (view == 403) mvc.perform(get("/api/v1/datasets/{id}/download", id).with(user)).andExpect(status().isForbidden());
    }
}
