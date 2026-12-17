package com.amnex.sarjan.sdf.release;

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
class DatasetRepository {

    enum Status { DRAFT, SUBMITTED, PUBLISHED, REJECTED }

    /** @param metrics the headline numbers with a dataset; everything from {@link #reports} */
    record Report(String kind, boolean passed, Map<String, Object> metrics) {}

    record Dataset(UUID id, UUID jobId, String name, String description, Status status, String sourceName, String mode,
                   Map<String, Integer> rowCounts, OutputCheck.Result checks, List<Report> reports, String createdBy,
                   Instant createdAt, Instant submittedAt, String decidedBy, Instant decidedAt, String decisionNote) {}

    private static final String SELECT = """
            SELECT d.*, j.mode, j.row_counts, s.name AS source_name,
                   (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'passed', r.passed, 'metrics', coalesce(r.metrics->'summary', '{}'))
                           ORDER BY r.kind DESC), '[]') FROM evaluation_report r WHERE r.dataset_id = d.id) AS reports
            FROM dataset d JOIN generation_job j ON j.id = d.job_id JOIN source s ON s.id = j.source_id""";

    private final JdbcClient db;
    private final JsonMapper json;

    DatasetRepository(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    List<Dataset> findByStatus(Status status) {
        return db.sql(SELECT + " WHERE d.status = :status ORDER BY coalesce(d.decided_at, d.submitted_at, d.created_at) DESC")
                .param("status", status.name()).query(this::dataset).list();
    }

    Optional<Dataset> find(UUID id) {
        return db.sql(SELECT + " WHERE d.id = :id").param("id", id).query(this::dataset).optional();
    }

    /** Locks the row so two decisions cannot overlap. */
    Optional<Dataset> findForUpdate(UUID id) {
        return db.sql(SELECT + " WHERE d.id = :id FOR UPDATE OF d").param("id", id).query(this::dataset).optional();
    }

    List<Report> reports(UUID id) {
        return db.sql("SELECT kind, passed, metrics FROM evaluation_report WHERE dataset_id = :id ORDER BY kind DESC").param("id", id)
                .query((rs, n) -> new Report(rs.getString(1), rs.getBoolean(2),
                        json.readValue(rs.getString(3), new TypeReference<Map<String, Object>>() {}))).list();
    }

    String storageKey(UUID id) {
        return db.sql("SELECT storage_key FROM dataset WHERE id = :id").param("id", id).query(String.class).single();
    }

    void submit(UUID id, String name, String description) {
        db.sql("UPDATE dataset SET status = 'SUBMITTED', name = :name, description = :description, submitted_at = now() WHERE id = :id")
                .param("name", name).param("description", description).param("id", id).update();
    }

    void decide(UUID id, Status status, String by, String note) {
        db.sql("UPDATE dataset SET status = :status, decided_by = :by, decided_at = now(), decision_note = :note WHERE id = :id")
                .param("status", status.name()).param("by", by).param("note", note).param("id", id).update();
    }

    private Dataset dataset(ResultSet rs, int row) throws SQLException {
        return new Dataset(rs.getObject("id", UUID.class), rs.getObject("job_id", UUID.class), rs.getString("name"),
                rs.getString("description"), Status.valueOf(rs.getString("status")), rs.getString("source_name"), rs.getString("mode"),
                json.readValue(rs.getString("row_counts"), new TypeReference<Map<String, Integer>>() {}),
                json.readValue(rs.getString("checks"), OutputCheck.Result.class),
                json.readValue(rs.getString("reports"), new TypeReference<List<Report>>() {}), rs.getString("created_by"),
                instant(rs, "created_at"), instant(rs, "submitted_at"), rs.getString("decided_by"), instant(rs, "decided_at"),
                rs.getString("decision_note"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var value = rs.getObject(column, OffsetDateTime.class);
        return value == null ? null : value.toInstant();
    }
}
