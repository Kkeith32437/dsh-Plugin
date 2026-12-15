import { reportablePath } from './Privacy.js';
const js = /^(?:(?:npm|pnpm)(?:\.cmd)? (?:run )?test|node(?:\.exe)?(?: --import tsx)? --test|(?:(?:npx|pnpm(?: exec)?)(?:\.cmd)? )?vitest(?: run)?)(?=$|[\s;&|<>])/i;
const py = /^(?:(?:python3?|py)(?:\.exe)? -m )?(?:pytest(?:\.exe)?|unittest(?: discover)?)(?=$|[\s;&|<>])/i;
const java = /^(?:(?:\.[\\/])?(?:mvnw?|gradlew?)(?:\.cmd|\.bat)?(?: -q)? (?:clean )?test|java(?:\.exe)? -jar (?:[\w.-]+[\\/])*junit-platform-console-standalone[\w.-]*\.jar(?: execute)?)(?=$|[\s;&|<>])/i;
const nodeFile = /^(?:\.\/)?(?:[\p{L}\p{N}_@*][\p{L}\p{N}_.@*-]*\/)*[\p{L}\p{N}_*][\p{L}\p{N}_.@*-]*\.[cm]?[jt]sx?$/u;
function framework(head) {
    // The JUnit launcher can include an arbitrary jar path, even another framework name.
    if (/^java/i.test(head))
        return 'junit';
    if (/pytest/i.test(head))
        return 'pytest';
    if (/unittest/i.test(head))
        return 'unittest';
    if (/vitest/i.test(head))
        return 'vitest';
    if (java.test(head))
        return /mvn/i.test(head) ? 'maven' : 'gradle';
    return 'node';
}
export function identify(cmd) {
    const head = (js.exec(cmd) || py.exec(cmd) || java.exec(cmd))?.[0];
    if (!head)
        return;
    const suite = framework(head);
    const tail = cmd.slice(head.length).trim();
    const unknown = { suite, scope: 'unknown', command: '复杂测试命令' };
    if (cmd.length > 200 || cmd.includes('..') || /[\r\n;&|<>\x60]/.test(cmd) ||
        /(?:token|secret|password|authorization|api[-_]?key|bearer|cookie)\s/i.test(cmd))
        return unknown;
    // Keep only fixed launcher names, known flags and validated relative Node test files.
    // Other selectors may contain usernames, class paths or arbitrary argument values.
    if (suite === 'node') {
        if (!tail) {
            const full = /^(?:npm|pnpm)(?:\.cmd)? test$/i.test(head);
            return { suite, scope: full ? 'full' : 'partial', command: head };
        }
        if (!/^(?:node|.* test -- )/i.test(cmd))
            return unknown;
        const files = tail.replace(/^-- /, '').split(' ');
        if (!files.every(file => nodeFile.test(file) && reportablePath(file.replace(/^\.\//, ''))))
            return unknown;
        return { suite, scope: 'partial', command: cmd };
    }
    if (suite === 'junit') {
        if (/^(?:(?:--class-path|-cp) [\w./\\:;-]+ )?--scan-class-?path$/i.test(tail)) {
            return { suite, scope: 'full', command: 'JUnit Console --scan-class-path' };
        }
        if (/^(?:--select-class|-c) [\w.$]+$/.test(tail)) {
            return { suite, scope: 'partial', command: 'JUnit Console --select-class [已隐藏]' };
        }
        return unknown;
    }
    if (!tail || /^(?:-[qv]+|--quiet|--verbose)(?: -[qv]+)*$/.test(tail) || (suite === 'vitest' && tail === '--run')) {
        return { suite, scope: 'full', command: cmd };
    }
    if (/^[\w./\\: *-]+$/u.test(tail) && !/(?:^| )--(?!tests? |quiet$|verbose$)/.test(tail)) {
        return { suite, scope: 'partial', command: head + ' [已隐藏参数]' };
    }
    return unknown;
}
export function counts(text, suite) {
    const lines = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').split(/\r?\n/).map(l => l.trim());
    const results = [];
    const add = (total, failed, omitted, passed = total - failed - omitted) => results.push({ total, passed, failed, omitted });
    const node = new Map(), junit = new Map();
    let unitTotal;
    for (const line of lines) {
        let m;
        if (suite === 'node' && (m = /^(?:ℹ|#)\s+(tests|pass|fail|skipped|todo|cancelled)\s+(\d+)$/.exec(line))) {
            if (node.has(m[1]))
                return;
            node.set(m[1], Number(m[2]));
        }
        if ((suite === 'node' || suite === 'vitest') && (m = /^Tests\s+(.+?)\s+\((\d+)\)$/.exec(line))) {
            const list = m[1].split(/\s*\|\s*/);
            if (list.some(x => !/^\d+ (?:passed|failed|skipped|todo|pending)$/.test(x)))
                return;
            const get = (re) => list.reduce((n, x) => n + (re.test(x) ? parseInt(x) : 0), 0);
            add(+m[2], get(/failed/), get(/skipped|todo|pending/), get(/passed/));
        }
        if (suite === 'pytest') {
            const s = line.replace(/^=+\s*|\s*=+$/g, '').replace(/ in [\d.]+s(?: \([^)]+\))?$/, '');
            if (/^\d+ (?:passed|failed|skipped|xfailed|xpassed|errors?|warnings?|deselected|rerun)(?:, \d+ (?:passed|failed|skipped|xfailed|xpassed|errors?|warnings?|deselected|rerun))*$/i.test(s)) {
                const list = s.split(', ');
                const get = (re) => list.reduce((n, x) => n + (re.test(x) ? parseInt(x) : 0), 0);
                add(get(/^(?!.*warning)/i), get(/ (?:failed|errors?)/i), get(/ (?:skipped|xfailed|xpassed|deselected|rerun)/i));
            }
        }
        if (suite === 'unittest') {
            if ((m = /^Ran (\d+) tests? in [\d.]+s$/.exec(line))) {
                if (unitTotal !== undefined)
                    return;
                unitTotal = +m[1];
            }
            if (unitTotal !== undefined && (m = /^(OK|FAILED)(?: \((.+)\))?$/.exec(line))) {
                const list = m[2]?.split(', ') || [];
                if (list.some(x => !/^(?:failures|errors|skipped|expected failures|unexpected successes)=\d+$/.test(x)))
                    return;
                const get = (re) => list.reduce((n, x) => n + (re.test(x) ? Number(x.split('=')[1]) : 0), 0);
                const failed = get(/^(?:failures|errors)=/);
                if ((m[1] === 'FAILED') !== !!failed)
                    return;
                add(unitTotal, failed, get(/^(?:skipped|expected|unexpected)/));
            }
        }
        if (suite === 'maven' && (m = /^(?:\[(?:INFO|ERROR|WARNING)\]\s*)?Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)$/.exec(line)))
            add(+m[1], +m[2] + +m[3], +m[4]);
        if (suite === 'gradle' && (m = /^(\d+) tests? completed(?:, (\d+) failed)?(?:, (\d+) skipped)?$/.exec(line)))
            add(+m[1], Number(m[2] || 0), Number(m[3] || 0));
        if (suite === 'junit' && (m = /^\[\s*(\d+)\s+tests?\s+(found|skipped|started|aborted|successful|failed)\s*\]$/.exec(line))) {
            if (junit.has(m[2]))
                return;
            junit.set(m[2], +m[1]);
        }
    }
    if (node.size)
        add(node.get('tests'), node.get('fail'), ['skipped', 'cancelled', 'todo'].reduce((n, k) => n + (node.get(k) || 0), 0), node.get('pass'));
    if (junit.size) {
        if (junit.get('started') !== junit.get('found') - junit.get('skipped'))
            return;
        add(junit.get('found'), junit.get('failed'), junit.get('skipped') + junit.get('aborted'), junit.get('successful'));
    }
    const r = results[0];
    if (results.length === 1 && r && Object.values(r).every(n => Number.isSafeInteger(n) && n >= 0) && r.total === r.passed + r.failed + r.omitted)
        return r;
}
