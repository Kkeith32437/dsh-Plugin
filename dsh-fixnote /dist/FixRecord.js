/** One open review per directory. A complete passing run closes it. */
export class FixRecord {
    id;
    directory;
    suite;
    history = [];
    paths = new Set();
    state = '待全量复测';
    baseline = 0;
    earlierRuns = 0;
    omittedFiles = false;
    original = '';
    rationale = '';
    touchedTest = false;
    constructor(id, directory, previousTotal = 0, suite = 'node') {
        this.id = id;
        this.directory = directory;
        this.suite = suite;
        this.baseline = previousTotal;
    }
    get status() { return this.state; }
    get fullCount() { return this.baseline; }
    get runs() { return this.history; }
    get files() { return Array.from(this.paths); }
    get testsChanged() { return this.touchedTest; }
    get hiddenRuns() { return this.earlierRuns; }
    get hiddenFiles() { return this.omittedFiles; }
    get suggestion() { return this.original; }
    get reason() { return this.rationale; }
    annotate(original, rationale) {
        this.original = original;
        this.rationale = rationale;
    }
    edited(path) {
        if (/(?:^|\/)(?:tests?|__tests__|spec)(?:\/|$)|\.(?:test|spec)\.[^/]+$|(?:^|\/)(?:test[-_][^/]+|[^/]+_test\.py|[^/]+Tests?\.java)$/iu.test(path)) {
            this.touchedTest = true;
        }
        if (this.paths.size < 30)
            this.paths.add(path);
        else if (!this.paths.has(path))
            this.omittedFiles = true;
    }
    observe(run) {
        if (run.scope === 'full') {
            if (run.total !== undefined && run.total < this.baseline) {
                run = { ...run, outcome: 'review', reason: '用例数从 ' + this.baseline + ' 减少到 ' + run.total };
            }
            if (run.total !== undefined)
                this.baseline = Math.max(this.baseline, run.total);
            this.state = run.outcome === 'pass' ? '全量通过' : run.outcome === 'fail' ? '待全量复测' : '待复核';
        }
        else if (run.outcome === 'review') {
            this.state = '待复核';
        }
        // Retain the starting evidence even when a long troubleshooting loop is condensed.
        if (this.history.length >= 16) {
            this.history.splice(1, 1);
            this.earlierRuns++;
        }
        this.history.push(run);
    }
}
