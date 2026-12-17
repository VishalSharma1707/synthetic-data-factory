package com.amnex.sarjan.sdf;

import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
class MeController {

    record Me(String username, List<String> roles) {}

    @GetMapping("/api/v1/me")
    Me me(Authentication authentication) {
        var roles = authentication.getAuthorities().stream()
                .map(a -> a.getAuthority())
                .filter(a -> a != null && a.startsWith("ROLE_"))
                .map(a -> a.substring("ROLE_".length()))
                .sorted()
                .toList();
        return new Me(authentication.getName(), roles);
    }
}
