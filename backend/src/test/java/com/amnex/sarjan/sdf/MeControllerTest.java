package com.amnex.sarjan.sdf;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(MeController.class)
@Import(SecurityConfig.class)
class MeControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean JwtDecoder decoder;

    @Test
    void noTokenIsRejected() throws Exception {
        mvc.perform(get("/api/v1/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void unknownPathIsRejectedWithoutToken() throws Exception {
        mvc.perform(get("/api/v1/does-not-exist")).andExpect(status().isUnauthorized());
    }

    @Test
    void invalidTokenIsRejected() throws Exception {
        when(decoder.decode("bad")).thenThrow(new BadJwtException("bad"));
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer bad")).andExpect(status().isUnauthorized());
    }

    @Test
    void keycloakRolesAreMapped() throws Exception {
        when(decoder.decode("good")).thenReturn(Jwt.withTokenValue("good").header("alg", "RS256")
                .subject("1").claim("preferred_username", "privacy").claim("roles", List.of("PRIVACY_OFFICER")).build());
        mvc.perform(get("/api/v1/me").header("Authorization", "Bearer good"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("privacy"))
                .andExpect(jsonPath("$.roles.length()").value(1))
                .andExpect(jsonPath("$.roles[0]").value("PRIVACY_OFFICER"));
    }
}
