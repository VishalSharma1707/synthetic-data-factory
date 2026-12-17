package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Provider;
import com.amnex.sarjan.sdf.source.Schema.Relationship;
import com.amnex.sarjan.sdf.source.Schema.Table;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Repository
class SourceRepository {

    enum Kind { SAMPLE, SCHEMA_ONLY }

    enum Status { PENDING, APPROVED, REJECTED }

    record Source(UUID id, String name, String description, Kind kind, Status status, String createdBy, Instant createdAt,
                  String decidedBy, Instant decidedAt, String decisionNote, List<String> warnings) {}

    private final JdbcClient db;
    private final JsonMapper json;

    SourceRepository(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    UUID insert(String name, String description, Kind kind, String createdBy, List<String> warnings) {
        return db.sql("""
                INSERT INTO source (name, description, kind, created_by, warnings)
                VALUES (:name, :description, :kind, :by, :warnings::jsonb) RETURNING id""")
                .param("name", name).param("description", description).param("kind", kind.name())
                .param("by", createdBy).param("warnings", json.writeValueAsString(warnings))
                .query(UUID.class).single();
    }

    List<Source> findAll() {
        return db.sql("SELECT * FROM source ORDER BY created_at DESC").query(this::source).list();
    }

    Optional<Source> find(UUID id) {
        return db.sql("SELECT * FROM source WHERE id = :id").param("id", id).query(this::source).optional();
    }

    /** Locks the row so an edit and a decision cannot overlap. */
    Optional<Source> findForUpdate(UUID id) {
        return db.sql("SELECT * FROM source WHERE id = :id FOR UPDATE").param("id", id).query(this::source).optional();
    }

    void decide(UUID id, Status status, String by, String note) {
        db.sql("UPDATE source SET status = :status, decided_by = :by, decided_at = now(), decision_note = :note WHERE id = :id")
                .param("status", status.name()).param("by", by).param("note", note).param("id", id).update();
    }

    void setWarnings(UUID id, List<String> warnings) {
        db.sql("UPDATE source SET warnings = :warnings::jsonb WHERE id = :id")
                .param("warnings", json.writeValueAsString(warnings)).param("id", id).update();
    }

    Map<String, String> storageKeys(UUID sourceId) {
        var keys = new HashMap<String, String>();
        db.sql("SELECT name, storage_key FROM source_table WHERE source_id = :id AND storage_key IS NOT NULL")
                .param("id", sourceId).query(rs -> { keys.put(rs.getString(1), rs.getString(2)); });
        return keys;
    }

    void replaceSchema(UUID sourceId, Schema schema, Map<String, String> storageKeys) {
        db.sql("DELETE FROM source_table WHERE source_id = :id").param("id", sourceId).update();
        var columnIds = new HashMap<List<String>, UUID>();
        for (var table : schema.tables()) {
            var tableId = db.sql("""
                    INSERT INTO source_table (source_id, name, row_count, storage_key)
                    VALUES (:source, :name, :rows, :key) RETURNING id""")
                    .param("source", sourceId).param("name", table.name()).param("rows", table.rowCount())
                    .param("key", storageKeys.get(table.name())).query(UUID.class).single();
            for (int i = 0; i < table.columns().size(); i++) {
                var c = table.columns().get(i);
                columnIds.put(List.of(table.name(), c.name()), db.sql("""
                        INSERT INTO source_column
                            (table_id, name, position, data_type, nullable, primary_key, personal, provider, rules)
                        VALUES (:table, :name, :position, :type, :nullable, :pk, :personal, :provider, :rules::jsonb)
                        RETURNING id""")
                        .param("table", tableId).param("name", c.name()).param("position", i)
                        .param("type", c.dataType().name()).param("nullable", c.nullable()).param("pk", c.primaryKey())
                        .param("personal", c.personal()).param("provider", c.provider() == null ? null : c.provider().name())
                        .param("rules", json.writeValueAsString(c.rules())).query(UUID.class).single());
            }
        }
        for (var r : schema.relationships()) {
            db.sql("INSERT INTO source_relationship (child_column_id, parent_column_id) VALUES (:child, :parent)")
                    .param("child", columnIds.get(List.of(r.childTable(), r.childColumn())))
                    .param("parent", columnIds.get(List.of(r.parentTable(), r.parentColumn()))).update();
        }
    }

    Schema schema(UUID sourceId) {
        record Row(String table, Long rows, Column column) {}
        var rows = db.sql("""
                SELECT t.name AS table_name, t.row_count, c.* FROM source_table t JOIN source_column c ON c.table_id = t.id
                WHERE t.source_id = :id ORDER BY t.name, c.position""").param("id", sourceId)
                .query((rs, n) -> new Row(rs.getString("table_name"), rs.getObject("row_count", Long.class), new Column(
                        rs.getString("name"), DataType.valueOf(rs.getString("data_type")), rs.getBoolean("nullable"),
                        rs.getBoolean("primary_key"), rs.getBoolean("personal"),
                        rs.getString("provider") == null ? null : Provider.valueOf(rs.getString("provider")),
                        json.readValue(rs.getString("rules"), new TypeReference<Map<String, Object>>() {})))).list();
        var tables = new ArrayList<Table>();
        for (var row : rows) {
            if (tables.isEmpty() || !tables.getLast().name().equals(row.table))
                tables.add(new Table(row.table, row.rows, new ArrayList<>()));
            tables.getLast().columns().add(row.column);
        }
        var relationships = db.sql("""
                SELECT ct.name, cc.name, pt.name, pc.name FROM source_relationship r
                JOIN source_column cc ON cc.id = r.child_column_id JOIN source_table ct ON ct.id = cc.table_id
                JOIN source_column pc ON pc.id = r.parent_column_id JOIN source_table pt ON pt.id = pc.table_id
                WHERE ct.source_id = :id ORDER BY ct.name, cc.position""").param("id", sourceId)
                .query((rs, n) -> new Relationship(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4))).list();
        return new Schema(tables, relationships);
    }

    private Source source(ResultSet rs, int row) throws SQLException {
        var decidedAt = rs.getObject("decided_at", OffsetDateTime.class);
        return new Source(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("description"),
                Kind.valueOf(rs.getString("kind")), Status.valueOf(rs.getString("status")), rs.getString("created_by"),
                rs.getObject("created_at", OffsetDateTime.class).toInstant(), rs.getString("decided_by"),
                decidedAt == null ? null : decidedAt.toInstant(), rs.getString("decision_note"),
                json.readValue(rs.getString("warnings"), new TypeReference<List<String>>() {}));
    }
}
