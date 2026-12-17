package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Relationship;
import com.amnex.sarjan.sdf.source.Schema.Table;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Works out types, primary keys and foreign keys from CSV data.
 * A foreign key needs both a matching name and every value present in the parent: values alone would
 * link unrelated columns that both happen to hold small numbers.
 */
final class SchemaDiscovery {

    private static final Set<DataType> KEY_TYPES = EnumSet.of(DataType.INTEGER, DataType.TEXT);

    record Result(Schema schema, List<String> warnings) {}

    private record Link(TableProfile parent, ColumnProfile parentKey, int score) {}

    private SchemaDiscovery() {}

    static Result discover(List<TableProfile> profiles) {
        var warnings = new ArrayList<String>();
        var keys = new HashMap<String, ColumnProfile>();
        for (var table : profiles) {
            var key = primaryKey(table);
            if (key == null) warnings.add(table.name() + ": no primary key found");
            else keys.put(table.name(), key);
        }

        var relationships = new ArrayList<Relationship>();
        var types = new HashMap<ColumnProfile, DataType>();
        for (var child : profiles) {
            for (var column : child.columns()) {
                var link = bestParent(child, column, profiles, keys);
                if (link == null) continue;
                var orphans = orphans(column, link.parentKey);
                if (orphans > 0) {
                    warnings.add("%s.%s looks like a link to %s, but %d of its values are missing there".formatted(
                            child.name(), column.name, link.parent.name(), orphans));
                    continue;
                }
                relationships.add(new Relationship(child.name(), column.name, link.parent.name(), link.parentKey.name));
                types.put(column, link.parentKey.type());
            }
        }

        var tables = profiles.stream().map(t -> new Table(t.name(), t.rows(), t.columns().stream()
                .map(c -> {
                    var personal = PersonalData.detect(c);
                    return new Column(c.name, types.getOrDefault(c, c.type()), c.hasBlanks(),
                            c == keys.get(t.name()), personal.isPresent(), personal.orElse(null), Map.of());
                }).toList())).toList();
        return new Result(new Schema(tables, relationships), warnings);
    }

    static long orphans(ColumnProfile child, ColumnProfile parentKey) {
        return child.distinct.stream().filter(v -> !parentKey.distinct.contains(v)).count();
    }

    private static ColumnProfile primaryKey(TableProfile table) {
        var own = ownKeyName(table);
        return table.columns().stream()
                .filter(c -> c.isUniqueAndFilled() && KEY_TYPES.contains(c.type()))
                .filter(c -> keyRank(c, own, table) < 4)
                .min(Comparator.comparingInt(c -> keyRank(c, own, table)))
                .orElse(null);
    }

    private static int keyRank(ColumnProfile column, String own, TableProfile table) {
        var name = lower(column.name);
        if (name.equals("id") || name.equals(own)) return 1;
        if (name.endsWith("_id")) return 2;
        return column == table.columns().getFirst() ? 3 : 4;
    }

    private static Link bestParent(TableProfile child, ColumnProfile column, List<TableProfile> profiles,
                                   Map<String, ColumnProfile> keys) {
        var childIsKey = column == keys.get(child.name());
        Link best = null;
        for (var parent : profiles) {
            var key = keys.get(parent.name());
            if (key == null || key == column) continue;
            int score = nameScore(column, parent, key);
            // Two tables can share a key name; only the table it is named after can be the parent.
            if (childIsKey && (score < 3 || ownKeyName(child).equals(lower(column.name)))) continue;
            if (score > 0 && (best == null || score > best.score)) best = new Link(parent, key, score);
        }
        return best;
    }

    /** 3: named after the parent table. 2: same name as its key. 1: ends with either, e.g. head_beneficiary_id. */
    private static int nameScore(ColumnProfile column, TableProfile parent, ColumnProfile key) {
        var name = lower(column.name);
        var own = ownKeyName(parent);
        var keyName = lower(key.name);
        if (name.equals(own)) return 3;
        if (keyName.equals("id")) return name.endsWith("_" + own) ? 1 : 0;
        if (name.equals(keyName)) return 2;
        return name.endsWith("_" + own) || name.endsWith("_" + keyName) ? 1 : 0;
    }

    /** households -> household_id, beneficiaries -> beneficiary_id */
    private static String ownKeyName(TableProfile table) {
        var name = lower(table.name());
        if (name.endsWith("ies")) name = name.substring(0, name.length() - 3) + "y";
        else if (name.endsWith("s") && !name.endsWith("ss")) name = name.substring(0, name.length() - 1);
        return name + "_id";
    }

    private static String lower(String value) {
        return value.toLowerCase(Locale.ROOT);
    }
}
