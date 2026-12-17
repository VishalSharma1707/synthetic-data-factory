package com.amnex.sarjan.sdf.release;

import com.amnex.sarjan.sdf.release.DatasetRepository.Dataset;
import com.amnex.sarjan.sdf.release.DatasetRepository.Report;

import java.util.ArrayList;
import java.util.List;

/** What a dataset must prove before anyone may release it. */
final class ReleaseRules {

    private ReleaseRules() {}

    /** Reasons this dataset cannot be released; empty means it can be put to the Privacy Officer. */
    static List<String> blockers(Dataset dataset) {
        var blockers = new ArrayList<String>();
        if (!dataset.checks().problems().isEmpty()) blockers.add("It breaks its own keys, links or rules");
        // Rules-only data never saw real data, so there is nothing to compare it with or leak from.
        if (dataset.mode().equals("RULES")) return blockers;
        for (var kind : List.of("UTILITY", "PRIVACY")) {
            var report = dataset.reports().stream().filter(r -> r.kind().equals(kind)).findFirst();
            if (report.isEmpty()) blockers.add("The " + kind.toLowerCase() + " report is missing");
            else if (!report.map(Report::passed).get()) blockers.add("The " + kind.toLowerCase() + " report did not pass");
        }
        return blockers;
    }
}
