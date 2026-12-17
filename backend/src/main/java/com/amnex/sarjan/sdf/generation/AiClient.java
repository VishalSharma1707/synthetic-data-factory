package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.source.Schema;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Calls the internal Python service. */
@Component
class AiClient {

    record GenerateRequest(Schema schema, Map<String, Integer> rowCounts, long seed) {}

    record Report(boolean passed, Map<String, Object> metrics) {}

    record Evaluation(Report utility, Report privacy) {}

    private static final MediaType ZIP = MediaType.parseMediaType("application/zip");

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

    /** Both return a zip with one CSV per table. */
    byte[] generateFromRules(GenerateRequest request) {
        return post("/v1/generate/rules", MediaType.APPLICATION_JSON, request, byte[].class);
    }

    byte[] generateFromSample(GenerateRequest request, Map<String, Path> sample) throws IOException {
        return post("/v1/generate/model", ZIP, pack(json.writeValueAsBytes(request), csvFiles(sample)), byte[].class);
    }

    /** Compares generated data with the sample it was learned from. Must get the same seed as the generation. */
    Evaluation evaluate(GenerateRequest request, Map<String, Path> sample, Path dataset) throws IOException {
        var files = csvFiles(sample);
        files.put("synthetic.zip", dataset);
        return post("/v1/evaluate", ZIP, pack(json.writeValueAsBytes(request), files), Evaluation.class);
    }

    private static Map<String, Path> csvFiles(Map<String, Path> tables) {
        var files = new HashMap<String, Path>();
        tables.forEach((table, path) -> files.put(table + ".csv", path));
        return files;
    }

    static byte[] pack(byte[] request, Map<String, Path> files) throws IOException {
        var content = new ByteArrayOutputStream();
        try (var zip = new ZipOutputStream(content)) {
            zip.putNextEntry(new ZipEntry("request.json"));
            zip.write(request);
            for (var file : files.entrySet()) {
                zip.putNextEntry(new ZipEntry(file.getKey()));
                Files.copy(file.getValue(), zip);
            }
        }
        return content.toByteArray();
    }

    private <T> T post(String path, MediaType type, Object body, Class<T> answer) {
        try {
            return http.post().uri(path).contentType(type).body(body).retrieve()
                    .onStatus(status -> status.value() == 422, (req, response) -> {
                        var detail = json.readTree(response.getBody()).path("detail");
                        throw new AiException(detail.isString() ? detail.stringValue() : "The generation service did not accept the request");
                    })
                    .onStatus(HttpStatusCode::isError, (req, response) -> {
                        throw new AiException("The generation service failed (status " + response.getStatusCode().value() + ")");
                    })
                    .body(answer);
        } catch (RestClientException e) {
            throw new AiException("The generation service could not be reached");
        }
    }
}
