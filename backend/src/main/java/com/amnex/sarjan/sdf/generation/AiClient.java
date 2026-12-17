package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.source.Schema;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.json.JsonMapper;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Map;

/** Calls the internal Python service. */
@Component
class AiClient {

    record GenerateRequest(Schema schema, Map<String, Integer> rowCounts, long seed) {}

    /** The message is safe to show to the user. */
    static class AiException extends RuntimeException {
        AiException(String message) {
            super(message);
        }
    }

    private final RestClient http;
    private final JsonMapper json;

    AiClient(@Value("${sdf.ai.url}") String url, @Value("${sdf.ai.token}") String token, JsonMapper json) {
        var client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(5)).build();
        var factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(Duration.ofMinutes(10));
        this.http = RestClient.builder().requestFactory(factory).baseUrl(url).defaultHeader("X-Service-Token", token).build();
        this.json = json;
    }

    /** Returns a zip with one CSV per table. */
    byte[] generateFromRules(GenerateRequest request) {
        try {
            return http.post().uri("/v1/generate/rules").body(request).retrieve()
                    .onStatus(status -> status.value() == 422, (req, response) -> {
                        var detail = json.readTree(response.getBody()).path("detail");
                        throw new AiException(detail.isString() ? detail.stringValue() : "The generation service did not accept the request");
                    })
                    .onStatus(HttpStatusCode::isError, (req, response) -> {
                        throw new AiException("The generation service failed (status " + response.getStatusCode().value() + ")");
                    })
                    .body(byte[].class);
        } catch (RestClientException e) {
            throw new AiException("The generation service could not be reached");
        }
    }
}
