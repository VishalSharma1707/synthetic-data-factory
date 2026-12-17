package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.DataType;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/** What is known about one CSV column after reading all of it. */
final class ColumnProfile {

    static final int MAX_CATEGORIES = 50;

    private record Candidate(DataType type, Predicate<String> accepts) {}

    // Most specific first; the first one that accepts every value wins. One entry per date format,
    // so a column mixing formats stays text instead of being read ambiguously.
    private static final List<Candidate> CANDIDATES = List.of(
            new Candidate(DataType.BOOLEAN, matches("(?i)true|false|yes|no")),
            // Leading zeros mean a code, not a number.
            new Candidate(DataType.INTEGER, matches("-?(0|[1-9]\\d{0,17})")),
            new Candidate(DataType.DECIMAL, matches("-?\\d{1,18}(\\.\\d+)?").and(matches("-?0\\d.*").negate())),
            new Candidate(DataType.DATE, date("uuuu-MM-dd")),
            new Candidate(DataType.DATE, date("dd/MM/uuuu")),
            new Candidate(DataType.DATE, date("dd-MM-uuuu")),
            new Candidate(DataType.TIMESTAMP, ColumnProfile::isTimestamp));

    final String name;
    final Set<String> distinct = new HashSet<>();
    private final List<Candidate> remaining = new ArrayList<>(CANDIDATES);
    private long filled;
    private long blank;

    ColumnProfile(String name) {
        this.name = name;
    }

    void add(String value) {
        if (value.isBlank()) {
            blank++;
            return;
        }
        filled++;
        if (distinct.add(value)) remaining.removeIf(c -> !c.accepts.test(value));
    }

    boolean hasBlanks() {
        return blank > 0;
    }

    boolean isUniqueAndFilled() {
        return filled > 0 && blank == 0 && hasNoRepeats();
    }

    boolean hasNoRepeats() {
        return distinct.size() == filled;
    }

    DataType type() {
        if (filled == 0) return DataType.TEXT;
        if (!remaining.isEmpty()) return remaining.getFirst().type;
        return distinct.size() <= MAX_CATEGORIES && distinct.size() * 2L <= filled ? DataType.CATEGORY : DataType.TEXT;
    }

    boolean allMatch(Pattern pattern) {
        return filled > 0 && distinct.stream().allMatch(v -> pattern.matcher(v).matches());
    }

    private static Predicate<String> matches(String regex) {
        return Pattern.compile(regex).asMatchPredicate();
    }

    private static Predicate<String> date(String pattern) {
        var format = DateTimeFormatter.ofPattern(pattern).withResolverStyle(ResolverStyle.STRICT);
        return value -> parses(() -> LocalDate.parse(value, format));
    }

    private static boolean isTimestamp(String value) {
        var iso = value.replace(' ', 'T');
        return parses(() -> LocalDateTime.parse(iso)) || parses(() -> OffsetDateTime.parse(iso));
    }

    private static boolean parses(Runnable parse) {
        try {
            parse.run();
            return true;
        } catch (DateTimeParseException e) {
            return false;
        }
    }
}
