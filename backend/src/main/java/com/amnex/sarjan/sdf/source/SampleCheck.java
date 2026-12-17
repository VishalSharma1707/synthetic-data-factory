package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Table;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Checks an edited schema against the sample data it describes, so a claimed key is a real key. */
final class SampleCheck {

    private SampleCheck() {}

    static List<String> problems(Schema schema, Map<String, TableProfile> profiles) {
        var described = schema.tables().stream()
                .collect(Collectors.toMap(Table::name, t -> t.columns().stream().map(Schema.Column::name).toList()));
        var actual = profiles.values().stream()
                .collect(Collectors.toMap(TableProfile::name, t -> t.columns().stream().map(c -> c.name).toList()));
        if (!described.equals(actual)) return List.of("Tables and columns must stay the same as in the uploaded files");

        var problems = new ArrayList<String>();
        for (var table : schema.tables()) {
            for (var column : table.columns()) {
                var profile = profiles.get(table.name()).column(column.name());
                var label = table.name() + "." + column.name();
                if (column.primaryKey() && !profile.isUniqueAndFilled())
                    problems.add(label + " has blank or repeated values, so it cannot be a primary key");
                if (!column.nullable() && profile.hasBlanks()) problems.add(label + " has blank values, so it must allow them");
                if (!profile.distinct.isEmpty() && !canRead(profile.type(), column.dataType()))
                    problems.add(label + " holds values that are not " + column.dataType());
            }
        }
        for (var r : schema.relationships()) {
            var orphans = SchemaDiscovery.orphans(profiles.get(r.childTable()).column(r.childColumn()),
                    profiles.get(r.parentTable()).column(r.parentColumn()));
            if (orphans > 0) problems.add("%s.%s has %d values missing from %s.%s".formatted(
                    r.childTable(), r.childColumn(), orphans, r.parentTable(), r.parentColumn()));
        }
        return problems;
    }

    static List<String> unmarkedPersonalColumns(Schema schema, Map<String, TableProfile> profiles) {
        return schema.tables().stream().flatMap(t -> t.columns().stream()
                .filter(c -> !c.personal() && PersonalData.detect(profiles.get(t.name()).column(c.name())).isPresent())
                .map(c -> t.name() + "." + c.name() + " looks personal but is not marked as personal")).toList();
    }

    static Schema withRealRowCounts(Schema schema, Map<String, TableProfile> profiles) {
        return new Schema(schema.tables().stream()
                .map(t -> new Table(t.name(), profiles.get(t.name()).rows(), t.columns())).toList(), schema.relationships());
    }

    /** Anything can be read as text or a category, and a whole number as a decimal. */
    private static boolean canRead(DataType actual, DataType wanted) {
        return wanted == actual || wanted == DataType.TEXT || wanted == DataType.CATEGORY
                || wanted == DataType.DECIMAL && actual == DataType.INTEGER;
    }
}
