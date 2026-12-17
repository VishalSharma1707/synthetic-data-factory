package com.amnex.sarjan.sdf.generation;

import com.amnex.sarjan.sdf.generation.AiClient.Evaluation;
import com.amnex.sarjan.sdf.generation.AiClient.Report;
import com.amnex.sarjan.sdf.generation.GenerationRepository.Job;
import com.amnex.sarjan.sdf.generation.GenerationRepository.JobStatus;
import com.amnex.sarjan.sdf.source.ApprovedSources;
import com.amnex.sarjan.sdf.source.ApprovedSources.ApprovedSource;
import com.amnex.sarjan.sdf.source.Schema;
import com.amnex.sarjan.sdf.source.Schema.Column;
import com.amnex.sarjan.sdf.source.Schema.DataType;
import com.amnex.sarjan.sdf.source.Schema.Table;
import com.amnex.sarjan.sdf.storage.FileStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JobWorkerTest {

    private static final UUID ID = UUID.randomUUID();
    private static final UUID SOURCE = UUID.randomUUID();
    private static final Schema SCHEMA = new Schema(List.of(new Table("t", null,
            List.of(new Column("id", DataType.INTEGER, false, true, false, null, null)))), List.of());

    private final GenerationService service = mock();
    private final ApprovedSources sources = mock();
    private final AiClient ai = mock();
    private final FileStorage files = mock();
    private final JobWorker worker = new JobWorker(mock(), service, sources, ai, files);

    @TempDir Path folder;

    @BeforeEach
    void storeInTempFolder() {
        when(files.path(any())).thenAnswer(call -> folder.resolve(call.getArgument(0, String.class).replace('/', '_')));
    }

    private void given(String mode, Map<String, String> sample) {
        when(service.get(ID)).thenReturn(new Job(ID, SOURCE, "s", mode, Map.of("t", 2), 1, JobStatus.RUNNING, null, "maker",
                null, null, null, null, null));
        when(sources.get(SOURCE)).thenReturn(new ApprovedSource(SCHEMA, sample));
    }

    /** What the generator returns, as it will be found in storage. */
    private void stored(String csv) throws IOException {
        Files.writeString(folder.resolve("made.csv"), csv);
        Files.write(files.path(GenerationService.storageKey(ID)), AiClient.pack(new byte[0], Map.of("t.csv", folder.resolve("made.csv"))));
    }

    @Test
    void aSampleIsLearnedFromAndRulesAreNot() throws IOException {
        stored("id\n1\n2\n");
        given("MODEL", Map.of("t", "sources/x/t.csv"));
        var evaluation = new Evaluation(new Report(true, Map.of()), new Report(false, Map.of()));
        when(ai.generateFromSample(any(), any())).thenReturn(new byte[0]);
        when(ai.evaluate(any(), any(), any())).thenReturn(evaluation);
        worker.run(ID);
        var sample = Map.of("t", files.path("sources/x/t.csv"));
        verify(ai).generateFromSample(any(), eq(sample));
        verify(ai, never()).generateFromRules(any());
        var dataset = files.path(GenerationService.storageKey(ID));
        verify(ai).evaluate(any(), eq(sample), eq(dataset));
        verify(service).succeed(any(), any(), eq(evaluation));
    }

    @Test
    void dataWithoutReportsIsNotKept() throws IOException {
        stored("id\n1\n2\n");
        given("MODEL", Map.of("t", "sources/x/t.csv"));
        when(ai.generateFromSample(any(), any())).thenReturn(new byte[0]);
        when(ai.evaluate(any(), any(), any())).thenThrow(new AiClient.AiException("down"));
        worker.run(ID);
        verify(files).deleteFolder(GenerationService.folder(ID));
        verify(service).fail(any(), eq("down"));
    }

    @Test
    void outputThatBreaksTheSchemaIsDiscarded() throws IOException {
        stored("id\n1\n1\n");
        given("RULES", Map.of());
        when(ai.generateFromRules(any())).thenReturn(new byte[0]);
        worker.run(ID);
        verify(files).deleteFolder(GenerationService.folder(ID));
        verify(service).fail(any(), contains("cannot be a primary key"));
        verify(service, never()).succeed(any(), any(), any());
    }

    @Test
    void modeFollowsFromTheSource() {
        assertThat(new ApprovedSource(SCHEMA, Map.of()).mode()).isEqualTo("RULES");
        assertThat(new ApprovedSource(SCHEMA, Map.of("t", "k")).mode()).isEqualTo("MODEL");
    }
}
