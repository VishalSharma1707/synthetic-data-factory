package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Relationship;
import com.amnex.sarjan.sdf.source.Schema.Table;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class SchemaRulesTest {

    private static Column key(String name) {
        return new Column(name, DataType.INTEGER, false, true, false, null, null);
    }

    private static Column number(String name, Map<String, Object> rules) {
        return new Column(name, DataType.INTEGER, true, false, false, null, rules);
    }

    private static Table table(String name, Column... columns) {
        return new Table(name, null, List.of(columns));
    }

    private static List<String> check(List<Table> tables, Relationship... links) {
        return SchemaRules.check(new Schema(tables, List.of(links)));
    }

    @Test
    void acceptsAValidSchemaIncludingASelfLink() {
        var a = table("a", key("id"), number("parent", Map.of("min", 1, "max", 5)));
        var b = table("b", key("id"), number("a_id", null));
        assertThat(check(List.of(a, b), new Relationship("a", "parent", "a", "id"), new Relationship("b", "a_id", "a", "id"))).isEmpty();
    }

    @Test
    void rejectsLoopsBetweenTables() {
        var a = table("a", key("id"), number("b_id", null));
        var b = table("b", key("id"), number("a_id", null));
        assertThat(check(List.of(a, b), new Relationship("a", "b_id", "b", "id"), new Relationship("b", "a_id", "a", "id")))
                .singleElement().asString().contains("loop");
    }

    @Test
    void rejectsBadLinks() {
        var a = table("a", key("id"), number("x", null));
        var b = table("b", key("id"), number("y", null));
        assertThat(check(List.of(a, b), new Relationship("b", "y", "a", "x"))).singleElement().asString().contains("primary key");
        assertThat(check(List.of(a, b), new Relationship("b", "nope", "a", "id"))).singleElement().asString().contains("does not exist");
    }

    @Test
    void rejectsBadColumns() {
        assertThat(check(List.of(table("a", key("id"), number("x", Map.of("min", 9, "max", 1)))))).hasSize(1);
        assertThat(check(List.of(table("a", key("id"), number("x", Map.of("minimum", 1)))))).hasSize(1);
        assertThat(check(List.of(table("a", key("id"), new Column("n", DataType.TEXT, true, false, true, null, null))))).hasSize(1);
        assertThat(check(List.of(table("a", key("id"), key("id2"))))).hasSize(1);
    }
}
