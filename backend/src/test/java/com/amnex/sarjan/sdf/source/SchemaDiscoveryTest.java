package com.amnex.sarjan.sdf.source;

import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Provider;
import com.amnex.sarjan.sdf.source.Schema.Relationship;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SchemaDiscoveryTest {

    private static final String HOUSEHOLDS = "household_id,district_name,pin\n1,Ahmedabad,380001\n2,Surat,395003\n3,Surat,395003\n4,Surat,395003\n";
    private static final String BENEFICIARIES = """
            beneficiary_id,household_id,full_name,mobile,dob,income,active
            10,1,Test One,9000000001,1980-01-31,1200.50,true
            11,1,Test Two,9000000002,1990-02-28,900,false
            12,3,Test Three,,2001-12-01,0,true
            """;
    private static final String PAYMENTS = "payment_id,beneficiary_id,amount,paid_at\n100,10,500,2026-01-01 10:00:00\n101,12,500,2026-02-01 10:00:00\n";
    private static final String VISITS_WITH_ORPHAN = "visit_id,household_id\n1,1\n2,99\n";

    private static TableProfile table(String name, String csv) {
        try {
            return TableProfile.read(name, new ByteArrayInputStream(csv.getBytes(StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new AssertionError(e);
        }
    }

    private static Column column(Schema schema, String table, String column) {
        return schema.tables().stream().filter(t -> t.name().equals(table)).flatMap(t -> t.columns().stream())
                .filter(c -> c.name().equals(column)).findFirst().orElseThrow();
    }

    @Test
    void findsKeysAndLinksAcrossThreeTables() {
        var result = SchemaDiscovery.discover(List.of(table("payment", PAYMENTS), table("beneficiaries", BENEFICIARIES),
                table("households", HOUSEHOLDS)));

        assertThat(result.warnings()).isEmpty();
        assertThat(result.schema().relationships()).containsExactlyInAnyOrder(
                new Relationship("beneficiaries", "household_id", "households", "household_id"),
                new Relationship("payment", "beneficiary_id", "beneficiaries", "beneficiary_id"));
        assertThat(column(result.schema(), "households", "household_id").primaryKey()).isTrue();
        assertThat(column(result.schema(), "beneficiaries", "beneficiary_id").primaryKey()).isTrue();
        assertThat(column(result.schema(), "beneficiaries", "household_id").primaryKey()).isFalse();
        assertThat(column(result.schema(), "payment", "payment_id").primaryKey()).isTrue();
        assertThat(SchemaRules.check(result.schema())).isEmpty();
    }

    @Test
    void infersTypesAndBlanks() {
        var schema = SchemaDiscovery.discover(List.of(table("beneficiary", BENEFICIARIES), table("payment", PAYMENTS))).schema();
        assertThat(column(schema, "beneficiary", "dob").dataType()).isEqualTo(DataType.DATE);
        assertThat(column(schema, "beneficiary", "income").dataType()).isEqualTo(DataType.DECIMAL);
        assertThat(column(schema, "beneficiary", "active").dataType()).isEqualTo(DataType.BOOLEAN);
        assertThat(column(schema, "beneficiary", "mobile").nullable()).isTrue();
        assertThat(column(schema, "beneficiary", "dob").nullable()).isFalse();
        assertThat(column(schema, "payment", "paid_at").dataType()).isEqualTo(DataType.TIMESTAMP);
    }

    @Test
    void marksPersonalColumnsButNotPlaceNames() {
        var schema = SchemaDiscovery.discover(List.of(table("beneficiary", BENEFICIARIES), table("household", HOUSEHOLDS))).schema();
        assertThat(column(schema, "beneficiary", "full_name").provider()).isEqualTo(Provider.IN_NAME);
        assertThat(column(schema, "beneficiary", "mobile").provider()).isEqualTo(Provider.IN_PHONE);
        assertThat(column(schema, "household", "district_name").personal()).isFalse();
    }

    @Test
    void findsPersonalDataByValueWhenTheNameHidesIt() {
        var schema = SchemaDiscovery.discover(List.of(table("t", "id,col7\n1,a@example.com\n2,b@example.com\n"))).schema();
        assertThat(column(schema, "t", "col7").provider()).isEqualTo(Provider.EMAIL);
    }

    @Test
    void orphansBecomeAWarningNotALink() {
        var result = SchemaDiscovery.discover(List.of(table("household", HOUSEHOLDS), table("visit", VISITS_WITH_ORPHAN)));
        assertThat(result.schema().relationships()).isEmpty();
        assertThat(result.warnings()).singleElement().asString().contains("visit.household_id").contains("1 of its values");
    }

    @Test
    void unrelatedNumbersAreNotLinked() {
        var result = SchemaDiscovery.discover(List.of(table("household", HOUSEHOLDS), table("item", "item_id,quantity\n1,1\n2,2\n3,2\n")));
        assertThat(result.schema().relationships()).isEmpty();
    }

    @Test
    void ambiguousValuesStayText() {
        var schema = SchemaDiscovery.discover(List.of(table("t", "id,code,d\n1,007,2026-01-02\n2,010,01/02/2026\n"))).schema();
        assertThat(column(schema, "t", "code").dataType()).isEqualTo(DataType.TEXT);
        assertThat(column(schema, "t", "d").dataType()).isEqualTo(DataType.TEXT);
    }

    @Test
    void readsExcelStyleByteOrderMark() {
        assertThat(table("t", "\uFEFFid,a\n1,x\n").columns().getFirst().name).isEqualTo("id");
    }

    @Test
    void rejectsBrokenFiles() {
        for (var csv : List.of("", "id,a\n", "id,a\n1\n", "id,ID\n1,2\n", "id,\n1,2\n", "id,a\n1,\"open\n"))
            assertThatThrownBy(() -> table("t", csv)).as(csv).isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> TableProfile.read("t", new ByteArrayInputStream(new byte[]{'i', 'd', '\n', (byte) 0xff, '\n'})))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("UTF-8");
    }

    @Test
    void editedSchemaMustMatchTheSample() {
        var profiles = Map.of("household", table("household", HOUSEHOLDS), "visit", table("visit", VISITS_WITH_ORPHAN));
        var found = SchemaDiscovery.discover(List.copyOf(profiles.values())).schema();
        assertThat(SampleCheck.problems(found, profiles)).isEmpty();

        var falseLink = new Schema(found.tables(), List.of(new Relationship("visit", "household_id", "household", "household_id")));
        assertThat(SampleCheck.problems(falseLink, profiles)).singleElement().asString().contains("1 values missing");
        assertThat(SampleCheck.problems(new Schema(found.tables().subList(0, 1), List.of()), profiles)).hasSize(1);
    }
}
