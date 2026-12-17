package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Relationship;
import com.amnex.sarjan.sdf.source.Schema.Table;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;

class OutputCheckTest {

    private static final Schema SCHEMA = new Schema(List.of(
            new Table("home", null, List.of(key("id"))),
            new Table("person", null, List.of(key("id"), column("home_id", DataType.INTEGER, false, Map.of()),
                    column("age", DataType.INTEGER, true, Map.of("min", 18, "max", 60)),
                    column("sex", DataType.CATEGORY, false, Map.of("values", List.of("F", "M"))),
                    column("born", DataType.DATE, false, Map.of("min", "1960-01-01")),
                    column("code", DataType.TEXT, false, Map.of("unique", true))))),
            List.of(new Relationship("person", "home_id", "home", "id")));

    @TempDir Path folder;

    private static Column key(String name) {
        return new Column(name, DataType.INTEGER, false, true, false, null, null);
    }

    private static Column column(String name, DataType type, boolean nullable, Map<String, Object> rules) {
        return new Column(name, type, nullable, false, false, null, rules);
    }

    private OutputCheck.Result check(String secondPerson) throws IOException {
        var zip = folder.resolve("t.zip");
        try (var out = new ZipOutputStream(Files.newOutputStream(zip))) {
            for (var file : Map.of("home.csv", "id\n1\n2\n", "person.csv",
                    "id,home_id,age,sex,born,code\n1,1,18,F,1960-01-01,a\n" + secondPerson + "\n").entrySet()) {
                out.putNextEntry(new ZipEntry(file.getKey()));
                out.write(file.getValue().getBytes());
            }
        }
        return OutputCheck.check(zip, SCHEMA, Map.of("home", 2, "person", 2));
    }

    @Test
    void passesGoodDataAndCountsWhatItChecked() throws IOException {
        assertThat(check("2,2,,M,1999-12-31,b")).isEqualTo(new OutputCheck.Result(4, 2, 1, 5, List.of()));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "1,2,20,M,1999-12-31,b | primary key", "2,9,20,M,1999-12-31,b | missing from home.id",
            "2,,20,M,1999-12-31,b | blank", "2,2,17,M,1999-12-31,b | below the minimum", "2,2,61,M,1999-12-31,b | above the maximum",
            "2,2,20,X,1999-12-31,b | allowed value", "2,2,20,M,1959-12-31,b | below the minimum",
            "2,2,20,M,1999-12-31,a | repeated", "2,2,old,M,1999-12-31,b | not INTEGER"})
    void catchesEachKindOfViolation(String row, String problem) throws IOException {
        assertThat(check(row).problems()).singleElement().asString().contains(problem);
    }
}
