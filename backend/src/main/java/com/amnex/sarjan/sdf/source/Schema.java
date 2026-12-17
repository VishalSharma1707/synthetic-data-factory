package com.amnex.sarjan.sdf.source;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.Map;

/** A multi-table schema: what discovery produces, users correct, and generators consume. */
public record Schema(@NotEmpty @Size(max = 20) List<@Valid Table> tables, List<@Valid Relationship> relationships) {

    public enum DataType { INTEGER, DECIMAL, TEXT, CATEGORY, BOOLEAN, DATE, TIMESTAMP }

    /** How a column is filled when its real values must not be learned from. */
    public enum Provider {
        IN_NAME, IN_PHONE, EMAIL, IN_ADDRESS, IN_AADHAAR, IN_PAN, ACCOUNT_NUMBER, IN_STATE, IN_DISTRICT, IN_PINCODE, MASK
    }

    public record Table(@NotBlank @Size(max = 63) String name, Long rowCount,
                        @NotEmpty @Size(max = 200) List<@Valid Column> columns) {}

    public record Column(@NotBlank @Size(max = 100) String name, @NotNull DataType dataType, boolean nullable,
                         boolean primaryKey, boolean personal, Provider provider, Map<String, Object> rules) {
        public Column {
            rules = rules == null ? Map.of() : rules;
        }
    }

    public record Relationship(@NotBlank String childTable, @NotBlank String childColumn,
                               @NotBlank String parentTable, @NotBlank String parentColumn) {}

    public Schema {
        relationships = relationships == null ? List.of() : relationships;
    }
}
