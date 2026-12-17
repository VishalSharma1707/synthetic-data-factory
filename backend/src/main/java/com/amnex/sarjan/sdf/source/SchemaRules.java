package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Checks a schema a person wrote or edited. Returns problems in plain words; empty means valid. */
final class SchemaRules {

    private static final Set<String> RULE_KEYS = Set.of("min", "max", "values", "unique");

    private SchemaRules() {}

    static List<String> check(Schema schema) {
        var problems = new ArrayList<String>();
        var columns = new HashMap<String, Map<String, Column>>();
        var tableNames = new HashSet<String>();
        for (var table : schema.tables()) {
            if (!table.name().matches("[A-Za-z_][A-Za-z0-9_]*"))
                problems.add("Table name " + table.name() + " may only use letters, digits and underscores");
            if (!tableNames.add(table.name().toLowerCase(Locale.ROOT))) problems.add("Two tables are named " + table.name());
            var byName = new HashMap<String, Column>();
            var columnNames = new HashSet<String>();
            for (var column : table.columns()) {
                var label = table.name() + "." + column.name();
                if (!columnNames.add(column.name().toLowerCase(Locale.ROOT))) problems.add("Two columns are named " + label);
                byName.put(column.name(), column);
                if (column.primaryKey() && column.nullable()) problems.add(label + " is a primary key, so it cannot be empty");
                if (column.primaryKey() && column.dataType() != DataType.INTEGER && column.dataType() != DataType.TEXT)
                    problems.add(label + " is a primary key, so its type must be integer or text");
                if (column.personal() && column.provider() == null)
                    problems.add(label + " is personal, so it needs a provider to fill it");
                checkRules(label, column, problems);
            }
            if (table.columns().stream().filter(Column::primaryKey).count() > 1)
                problems.add(table.name() + " has more than one primary key column; only single-column keys are supported");
            columns.put(table.name(), byName);
        }

        var parents = new HashMap<String, Set<String>>();
        var linked = new HashSet<String>();
        for (var r : schema.relationships()) {
            var label = r.childTable() + "." + r.childColumn();
            var child = columns.getOrDefault(r.childTable(), Map.of()).get(r.childColumn());
            var parent = columns.getOrDefault(r.parentTable(), Map.of()).get(r.parentColumn());
            if (child == null || parent == null) {
                problems.add("The link from " + label + " uses a table or column that does not exist");
                continue;
            }
            if (child == parent) problems.add(label + " cannot link to itself");
            if (!linked.add(label)) problems.add(label + " has more than one link");
            if (!parent.primaryKey())
                problems.add(label + " must link to a primary key, but " + r.parentTable() + "." + r.parentColumn() + " is not one");
            if (child.dataType() != parent.dataType()) problems.add(label + " and the key it links to have different types");
            if (!r.childTable().equals(r.parentTable()))
                parents.computeIfAbsent(r.childTable(), k -> new HashSet<>()).add(r.parentTable());
        }
        if (hasCycle(parents)) problems.add("The links form a loop, so no table can be generated first");
        return problems;
    }

    private static void checkRules(String label, Column column, List<String> problems) {
        for (var key : column.rules().keySet()) {
            if (!RULE_KEYS.contains(key)) problems.add(label + " has an unknown rule: " + key);
        }
        var values = column.rules().get("values");
        if (values != null && !(values instanceof List<?> list && !list.isEmpty()))
            problems.add(label + ": values must be a non-empty list");
        var unique = column.rules().get("unique");
        if (unique != null && !(unique instanceof Boolean)) problems.add(label + ": unique must be true or false");
        var numeric = column.dataType() == DataType.INTEGER || column.dataType() == DataType.DECIMAL;
        var min = column.rules().get("min");
        var max = column.rules().get("max");
        if (numeric) {
            if (min != null && !(min instanceof Number) || max != null && !(max instanceof Number))
                problems.add(label + ": min and max must be numbers");
            else if (min instanceof Number a && max instanceof Number b && a.doubleValue() > b.doubleValue())
                problems.add(label + ": min is larger than max");
        } else if (column.dataType() == DataType.DATE) {
            if (min != null && !isDate(min) || max != null && !isDate(max))
                problems.add(label + ": min and max must be dates such as 2026-01-31");
            else if (min != null && max != null && min.toString().compareTo(max.toString()) > 0)
                problems.add(label + ": min is later than max");
        } else if (min != null || max != null) {
            problems.add(label + ": min and max only apply to numbers and dates");
        }
    }

    private static boolean isDate(Object value) {
        try {
            java.time.LocalDate.parse(value.toString());
            return true;
        } catch (java.time.format.DateTimeParseException e) {
            return false;
        }
    }

    private static boolean hasCycle(Map<String, Set<String>> parents) {
        var waiting = new HashMap<String, Set<String>>();
        parents.forEach((child, set) -> waiting.put(child, new HashSet<>(set)));
        // Repeatedly drop tables whose parents are all done; whatever is left is in, or behind, a loop.
        while (true) {
            var ready = waiting.values().stream().flatMap(Set::stream).filter(p -> !waiting.containsKey(p)).toList();
            waiting.values().forEach(set -> ready.forEach(set::remove));
            if (!waiting.values().removeIf(Set::isEmpty)) return !waiting.isEmpty();
        }
    }
}
