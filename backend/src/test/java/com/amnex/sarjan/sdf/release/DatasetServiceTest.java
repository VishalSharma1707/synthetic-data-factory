package com.amnex.sarjan.sdf.release;

import com.amnex.sarjan.sdf.audit.AuditLog;
import com.amnex.sarjan.sdf.release.DatasetRepository.Dataset;
import com.amnex.sarjan.sdf.release.DatasetRepository.Report;
import com.amnex.sarjan.sdf.release.DatasetRepository.Status;
import com.amnex.sarjan.sdf.source.OutputCheck;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DatasetServiceTest {

    private static final UUID ID = UUID.randomUUID();
    private static final Report GOOD_UTILITY = new Report("UTILITY", true, Map.of());
    private static final Report GOOD_PRIVACY = new Report("PRIVACY", true, Map.of());

    private final DatasetRepository datasets = mock();
    private final DatasetService service = new DatasetService(datasets, mock(FileStorage.class), mock(AuditLog.class));

    private static Dataset dataset(Status status, String mode, Report... reports) {
        return new Dataset(ID, ID, "n", "", status, "s", mode, Map.of("t", 1), new OutputCheck.Result(1, 1, 0, 0, List.of()),
                List.of(reports), "maker", null, null, null, null, null);
    }

    private void given(Dataset dataset) {
        when(datasets.find(ID)).thenReturn(Optional.of(dataset));
        when(datasets.findForUpdate(ID)).thenReturn(Optional.of(dataset));
    }

    private static void refused(int status, String reason, ThrowingCallable action) {
        assertThatThrownBy(action).isInstanceOfSatisfying(ResponseStatusException.class, e -> {
            assertThat(e.getStatusCode().value()).isEqualTo(status);
            assertThat(e.getReason()).contains(reason);
        });
    }

    @Test
    void publishesWhenSomeoneElseApproves() {
        given(dataset(Status.SUBMITTED, "RULES"));
        service.decide(ID, true, "", "officer");
        verify(datasets).decide(ID, Status.PUBLISHED, "officer", "");
    }

    @Test
    void nobodyDecidesOnTheirOwnDataset() {
        given(dataset(Status.SUBMITTED, "RULES"));
        refused(403, "you generated", () -> service.decide(ID, true, "", "maker"));
        verify(datasets, never()).decide(any(), any(), any(), any());
    }

    @Test
    void onlyTheMakerSubmits() {
        given(dataset(Status.DRAFT, "RULES"));
        refused(403, "generated this dataset", () -> service.submit(ID, "n", "d", "other"));
    }

    @Test
    void stepsCannotBeSkippedOrRepeated() {
        given(dataset(Status.DRAFT, "RULES"));
        refused(409, "not waiting", () -> service.decide(ID, true, "", "officer"));
        for (var status : List.of(Status.SUBMITTED, Status.PUBLISHED, Status.REJECTED)) {
            given(dataset(status, "RULES"));
            refused(409, "already been submitted", () -> service.submit(ID, "n", "d", "maker"));
        }
    }

    @Test
    void rejectingNeedsAReason() {
        given(dataset(Status.SUBMITTED, "RULES"));
        refused(400, "reason", () -> service.decide(ID, false, "", "officer"));
    }

    @Test
    void onlyPublishedDatasetsCanBeDownloaded() {
        for (var status : List.of(Status.DRAFT, Status.SUBMITTED, Status.REJECTED)) {
            given(dataset(status, "RULES"));
            refused(409, "not been released", () -> service.download(ID, "maker"));
        }
        given(dataset(Status.PUBLISHED, "RULES"));
        assertThat(service.download(ID, "anyone").fileName()).isEqualTo("n.zip");
    }

    @Test
    void modelDataNeedsBothReportsToPass() {
        given(dataset(Status.DRAFT, "MODEL"));
        refused(409, "utility report is missing. The privacy report is missing", () -> service.submit(ID, "n", "d", "maker"));

        given(dataset(Status.SUBMITTED, "MODEL", GOOD_UTILITY, new Report("PRIVACY", false, Map.of())));
        refused(409, "privacy report did not pass", () -> service.decide(ID, true, "", "officer"));
        service.decide(ID, false, "Too close to real rows", "officer");

        given(dataset(Status.SUBMITTED, "MODEL", GOOD_UTILITY, GOOD_PRIVACY));
        service.decide(ID, true, "", "officer");
        verify(datasets).decide(ID, Status.PUBLISHED, "officer", "");
    }

    @Test
    void fileNamesAreSafe() {
        assertThat(DatasetService.fileName("QA: Beneficiary / June\r\n\"x\"")).isEqualTo("qa-beneficiary-june-x.zip");
        assertThat(DatasetService.fileName("ગુજરાત")).isEqualTo("dataset.zip");
    }
}
