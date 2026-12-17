package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Provider;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/** Suggests which columns identify a person, from the column name first and then from its values. */
final class PersonalData {

    private static final Map<String, Provider> BY_WORD = Map.ofEntries(
            Map.entry("phone", Provider.IN_PHONE), Map.entry("mobile", Provider.IN_PHONE),
            Map.entry("email", Provider.EMAIL), Map.entry("address", Provider.IN_ADDRESS),
            Map.entry("aadhaar", Provider.IN_AADHAAR), Map.entry("aadhar", Provider.IN_AADHAAR),
            Map.entry("pan", Provider.IN_PAN), Map.entry("account", Provider.ACCOUNT_NUMBER),
            Map.entry("surname", Provider.IN_NAME), Map.entry("firstname", Provider.IN_NAME),
            Map.entry("lastname", Provider.IN_NAME), Map.entry("fullname", Provider.IN_NAME));

    /** "name" next to one of these names a thing or place, not a person. */
    private static final Set<String> NOT_A_PERSON = Set.of("district", "state", "scheme", "village", "bank", "branch",
            "product", "city", "taluka", "block", "country", "department", "file", "item", "company");

    private static final Map<Pattern, Provider> BY_VALUE = new LinkedHashMap<>();
    static {
        BY_VALUE.put(Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+"), Provider.EMAIL);
        BY_VALUE.put(Pattern.compile("(\\+91[- ]?)?[6-9]\\d{9}"), Provider.IN_PHONE);
        BY_VALUE.put(Pattern.compile("[2-9]\\d{3}[ -]?\\d{4}[ -]?\\d{4}"), Provider.IN_AADHAAR);
        BY_VALUE.put(Pattern.compile("[A-Z]{5}\\d{4}[A-Z]"), Provider.IN_PAN);
    }

    private PersonalData() {}

    static Optional<Provider> detect(ColumnProfile column) {
        var words = words(column.name);
        for (var word : words) {
            if (BY_WORD.containsKey(word)) return Optional.of(BY_WORD.get(word));
        }
        if (words.contains("name") && Collections.disjoint(words, NOT_A_PERSON)) return Optional.of(Provider.IN_NAME);
        return BY_VALUE.entrySet().stream().filter(e -> column.allMatch(e.getKey())).map(Map.Entry::getValue).findFirst();
    }

    /** "fatherName", "father_name" and "Father Name" all become [father, name]. */
    private static List<String> words(String column) {
        return Arrays.asList(column.replaceAll("([a-z])([A-Z])", "$1_$2").toLowerCase(Locale.ROOT).split("[^a-z0-9]+"));
    }
}
