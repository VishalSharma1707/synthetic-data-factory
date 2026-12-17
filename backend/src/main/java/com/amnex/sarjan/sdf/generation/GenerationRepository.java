package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.source.OutputCheck;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Repository
class GenerationRepository {

    enum JobStatus { QUEUED, RUNNING, SUCCEEDED, FAILED }

    record Job(UUID id, UUID sourceId, String sourceName, String mode, Map<String, Integer> rowCounts, long seed,
               JobStatus status, String error, String requestedBy, Instant requestedAt, Instant startedAt, Instant finishedAt,
               UUID datasetId, OutputCheck.Result checks) {}

    private static final String SELECT = """
            SELECT j.*, s.name AS source_name, d.id AS dataset_id, d.checks FROM generation_job j
            JOIN source s ON s.id = j.source_id LEFT JOIN dataset d ON d.job_id = j.id""";

    private final JdbcClient db;
    private final JsonMapper json;

    GenerationRepository(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    UUID insert(UUID sourceId, String mode, Map<String, Integer> rowCounts, long seed, String user) {
        return db.sql("""
                INSERT INTO generation_job (source_id, mode, row_counts, seed, requested_by)
                VALUES (:source, :mode, :counts::jsonb, :seed, :by) RETURNING id""")
                .param("source", sourceId).param("mode", mode).param("counts", json.writeValueAsString(rowCounts))
                .param("seed", seed).param("by", user).query(UUID.class).single();
    }

    List<Job> findAll() {
        return db.sql(SELECT + " ORDER BY j.requested_at DESC LIMIT 100").query(this::job).list();
    }

    Optional<Job> find(UUID id) {
        return db.sql(SELECT + " WHERE j.id = :id").param("id", id).query(this::job).optional();
    }

    /** Takes the oldest waiting job. SKIP LOCKED means two servers never take the same one. */
    Optional<UUID> claimNext() {
        return db.sql("""
                UPDATE generation_job SET status = 'RUNNING', started_at = now() WHERE id = (
                    SELECT id FROM generation_job WHERE status = 'QUEUED' ORDER BY requested_at LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING id""").query(UUID.class).optional();
    }

    UUID succeed(Job job, String storageKey, OutputCheck.Result checks) {
        finish(job.id, JobStatus.SUCCEEDED, null);
        return db.sql("""
                INSERT INTO dataset (job_id, name, storage_key, checks, created_by)
                VALUES (:job, :name, :key, :checks::jsonb, :by) RETURNING id""")
                .param("job", job.id).param("name", job.sourceName).param("key", storageKey)
                .param("checks", json.writeValueAsString(checks)).param("by", job.requestedBy).query(UUID.class).single();
    }

    void addReport(UUID dataset, String kind, AiClient.Report report) {
        db.sql("INSERT INTO evaluation_report (dataset_id, kind, passed, metrics) VALUES (:dataset, :kind, :passed, :metrics::jsonb)")
                .param("dataset", dataset).param("kind", kind).param("passed", report.passed())
                .param("metrics", json.writeValueAsString(report.metrics())).update();
    }

    void fail(UUID id, String error) {
        finish(id, JobStatus.FAILED, error);
    }

    int failInterrupted() {
        return db.sql("""
                UPDATE generation_job SET status = 'FAILED', finished_at = now(),
                    error = 'The server restarted while this was running. Please request it again.'
                WHERE status = 'RUNNING'""").update();
    }

    private void finish(UUID id, JobStatus status, String error) {
        db.sql("UPDATE generation_job SET status = :status, error = :error, finished_at = now() WHERE id = :id")
                .param("status", status.name()).param("error", error).param("id", id).update();
    }

    private Job job(ResultSet rs, int row) throws SQLException {
        var checks = rs.getString("checks");
        return new Job(rs.getObject("id", UUID.class), rs.getObject("source_id", UUID.class), rs.getString("source_name"),
                rs.getString("mode"), json.readValue(rs.getString("row_counts"), new TypeReference<Map<String, Integer>>() {}),
                rs.getLong("seed"), JobStatus.valueOf(rs.getString("status")), rs.getString("error"), rs.getString("requested_by"),
                instant(rs, "requested_at"), instant(rs, "started_at"), instant(rs, "finished_at"),
                rs.getObject("dataset_id", UUID.class), checks == null ? null : json.readValue(checks, OutputCheck.Result.class));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
