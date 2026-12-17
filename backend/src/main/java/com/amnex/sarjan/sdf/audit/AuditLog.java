package com.amnex.sarjan.sdf.audit;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;
import java.util.UUID;

/** Writes to the append-only audit table, in the caller's transaction. */
@Component
public class AuditLog {

    private final JdbcClient db;
    private final JsonMapper json;

    AuditLog(JdbcClient db, JsonMapper json) {
        this.db = db;
        this.json = json;
    }

    public void record(String actor, String action, String entityType, UUID entityId, Map<String, ?> detail) {
        db.sql("""
                INSERT INTO audit_event (actor, action, entity_type, entity_id, detail)
                VALUES (:actor, :action, :type, :id, :detail::jsonb)""")
                .param("actor", actor).param("action", action).param("type", entityType).param("id", entityId)
                .param("detail", json.writeValueAsString(detail)).update();
    }
}
