package com.amnex.sarjan.sdf.source;

import org.apache.commons.csv.CSVException;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;

/** One CSV file, read once and summarised. */
record TableProfile(String name, long rows, List<ColumnProfile> columns) {

    static final int MAX_ROWS = 500_000;
    static final int MAX_COLUMNS = 200;

    static TableProfile read(String name, InputStream csv) throws IOException {
        // newDecoder() rejects bytes that are not UTF-8 instead of silently replacing them.
        try (var reader = new BufferedReader(new InputStreamReader(csv, StandardCharsets.UTF_8.newDecoder()))) {
            reader.mark(1);
            if (reader.read() != '\uFEFF') reader.reset();
            try (var parser = CSVParser.parse(reader, CSVFormat.RFC4180.builder().setIgnoreEmptyLines(true).get())) {
                return read(name, parser);
            }
        } catch (CharacterCodingException e) {
            throw invalid(name, "is not UTF-8 text");
        } catch (CSVException | UncheckedIOException e) {
            if (e instanceof UncheckedIOException u && u.getCause() instanceof CharacterCodingException)
                throw invalid(name, "is not UTF-8 text");
            throw invalid(name, "is not a valid CSV file");
        }
    }

    private static TableProfile read(String name, CSVParser parser) {
        var records = parser.iterator();
        if (!records.hasNext()) throw invalid(name, "is empty");
        var header = records.next().stream().map(String::strip).toList();
        if (header.size() > MAX_COLUMNS) throw invalid(name, "has more than " + MAX_COLUMNS + " columns");
        var seen = new HashSet<String>();
        for (var column : header) {
            if (column.isEmpty()) throw invalid(name, "has a column with no name");
            if (column.length() > 100) throw invalid(name, "has a column name longer than 100 characters");
            if (!seen.add(column.toLowerCase(Locale.ROOT))) throw invalid(name, "has two columns named " + column);
        }
        var columns = header.stream().map(ColumnProfile::new).toList();
        long rows = 0;
        while (records.hasNext()) {
            var record = records.next();
            if (++rows > MAX_ROWS) throw invalid(name, "has more than " + MAX_ROWS + " rows");
            if (record.size() != columns.size())
                throw invalid(name, "row " + rows + " has " + record.size() + " values, expected " + columns.size());
            for (int i = 0; i < columns.size(); i++) columns.get(i).add(record.get(i).strip());
        }
        if (rows == 0) throw invalid(name, "has a header but no rows");
        return new TableProfile(name, rows, columns);
    }

    ColumnProfile column(String columnName) {
        return columns.stream().filter(c -> c.name.equals(columnName)).findFirst().orElse(null);
    }

    private static ResponseStatusException invalid(String table, String problem) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Table " + table + " " + problem);
    }
}
