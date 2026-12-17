package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.zip.ZipFile;

/**
 * Re-reads generated files and checks them against the schema. It shares no code with the generator,
 * so a generator bug cannot hide itself.
 */
public final class OutputCheck {

    /** @param problems empty when every key, link and rule holds */
    public record Result(long rows, int keys, int links, int rules, List<String> problems) {}

    private OutputCheck() {}

    public static Result check(Path zip, Schema schema, Map<String, Integer> rowCounts) throws IOException {
        var profiles = new HashMap<String, TableProfile>();
        try (var archive = new ZipFile(zip.toFile())) {
            for (var table : schema.tables()) {
                var entry = archive.getEntry(table.name() + ".csv");
                if (entry == null) return new Result(0, 0, 0, 0, List.of("Table " + table.name() + " is missing"));
                profiles.put(table.name(), TableProfile.read(table.name(), archive.getInputStream(entry)));
            }
        }
        var problems = new ArrayList<>(SampleCheck.problems(schema, profiles));
        int keys = 0;
        int rules = 0;
        // Column checks need the columns to be there
        if (problems.isEmpty()) {
            for (var table : schema.tables()) {
                var profile = profiles.get(table.name());
                if (profile.rows() != rowCounts.get(table.name()))
                    problems.add("%s has %d rows, expected %d".formatted(table.name(), profile.rows(), rowCounts.get(table.name())));
                for (var column : table.columns()) {
                    if (column.primaryKey()) keys++;
                    rules += column.rules().size();
                    checkRules(table.name() + "." + column.name(), column, profile.column(column.name()), problems);
                }
            }
        }
        return new Result(profiles.values().stream().mapToLong(TableProfile::rows).sum(), keys,
                schema.relationships().size(), rules, problems);
    }

    private static void checkRules(String label, Column column, ColumnProfile profile, List<String> problems) {
        var rules = column.rules();
        if (Boolean.TRUE.equals(rules.get("unique")) && !profile.hasNoRepeats()) problems.add(label + " has repeated values");
        if (rules.get("values") instanceof List<?> allowed) {
            var texts = allowed.stream().map(String::valueOf).collect(Collectors.toSet());
            report(label, "is not an allowed value", profile.distinct.stream().filter(v -> !texts.contains(v)).count(), problems);
        }
        var min = rules.get("min");
        var max = rules.get("max");
        if (min != null) report(label, "is below the minimum",
                profile.distinct.stream().filter(v -> compare(column.dataType(), v, min) < 0).count(), problems);
        if (max != null) report(label, "is above the maximum",
                profile.distinct.stream().filter(v -> compare(column.dataType(), v, max) > 0).count(), problems);
    }

    private static int compare(DataType type, String value, Object limit) {
        return type == DataType.DATE ? value.compareTo(limit.toString())
                : new BigDecimal(value).compareTo(new BigDecimal(limit.toString()));
    }

    private static void report(String label, String problem, long count, List<String> problems) {
        if (count > 0) problems.add("%s: %d different values where each %s".formatted(label, count, problem));
    }
}
