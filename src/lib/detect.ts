import type {
  Lead,
  LeadEntities,
  LeadSeverity,
  NormalizedEvent,
  RuleId,
  RuleMeta,
  RuleSettings,
} from './types';
import { sortLeads, uniqueSorted } from './format';

export const RULE_META: Record<RuleId, RuleMeta> = {
  'login-burst': {
    id: 'login-burst',
    name: 'Login burst',
    short: 'Burst',
    description:
      'Several failed logins from one source within a short window. This can be a mistyped password, a stale script, or password guessing.',
    limits:
      'A burst is not proof of an attack. Shared egress IPs, broken automation, and user error cause the same pattern.',
  },
  'password-spray': {
    id: 'password-spray',
    name: 'Failures across accounts',
    short: 'Spray pattern',
    description:
      'Failed logins from one source against three or more accounts in a short window. This looks like password spraying.',
    limits:
      'A proxy, NAT gateway, or SSO front end can group unrelated users behind one IP. Verify the source and accounts.',
  },
  'failure-then-success': {
    id: 'failure-then-success',
    name: 'Failures then success',
    short: 'Fail → success',
    description:
      'A run of failed logins for one account followed by a successful login in the same window. This may be a guessed or eventually correct password.',
    limits:
      'Users forget passwords and try again. Only investigate if the source, host, or time is unusual for the account.',
  },
  'new-privilege': {
    id: 'new-privilege',
    name: 'Privilege change',
    short: 'Privilege',
    description:
      'A group, role, or privilege change in the imported logs. These events are high value because they change what an account can do.',
    limits:
      'Planned admin work and onboarding create the same events. Compare with change records and approvals.',
  },
  'rare-process': {
    id: 'rare-process',
    name: 'Rare process',
    short: 'Rare process',
    description:
      'A process name appears only once in this dataset. Rare executions are worth checking, because unusual tools and LOLBins stand out.',
    limits:
      'Rarity is relative to the imported data, not the fleet. A one-off installer is rare too. Confirm the binary path, hash and parent.',
  },
  'off-hours': {
    id: 'off-hours',
    name: 'Outside work hours',
    short: 'Off-hours',
    description:
      'A successful login outside the configured work window. Attackers often work when nobody watches.',
    limits:
      'Time zones, on-call work and travel produce off-hours logins. The imported timestamps are treated as UTC.',
  },
};

function entitiesOf(events: NormalizedEvent[]): LeadEntities {
  return {
    accounts: uniqueSorted(events.map((event) => event.account)),
    hosts: uniqueSorted(events.map((event) => event.host)),
    ips: uniqueSorted(events.flatMap((event) => [event.sourceIp, event.destIp])),
    processes: uniqueSorted(events.map((event) => event.process)),
  };
}

function makeLead(input: {
  ruleId: RuleId;
  index: number;
  title: string;
  hypothesis: string;
  severity: LeadSeverity;
  events: NormalizedEvent[];
  rationale: string;
  nextChecks: string[];
}): Lead {
  const events = [...input.events].sort((a, b) => a.timestamp - b.timestamp);
  const first = events[0];
  return {
    id: `${input.ruleId}:${events.length}:${Math.round(first.timestamp / 1000)}:${input.index}`,
    ruleId: input.ruleId,
    title: input.title,
    hypothesis: input.hypothesis,
    severity: input.severity,
    eventIds: events.map((event) => event.id),
    timeStart: first.timestamp,
    timeEnd: events[events.length - 1].timestamp,
    rationale: input.rationale,
    nextChecks: input.nextChecks,
    entities: entitiesOf(events),
  };
}

function sortedByTime(events: NormalizedEvent[]): NormalizedEvent[] {
  return [...events].sort((a, b) => a.timestamp - b.timestamp);
}

function burstClusters(events: NormalizedEvent[], windowMs: number): NormalizedEvent[][] {
  const groups = new Map<string, NormalizedEvent[]>();
  for (const event of events) {
    const key = event.sourceIp || event.account;
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(event);
    groups.set(key, list);
  }
  const clusters: NormalizedEvent[][] = [];
  for (const list of groups.values()) {
    let current: NormalizedEvent[] = [];
    for (const event of sortedByTime(list)) {
      if (current.length === 0) {
        current.push(event);
        continue;
      }
      if (event.timestamp - current[0].timestamp <= windowMs) {
        current.push(event);
      } else {
        clusters.push(current);
        current = [event];
      }
    }
    if (current.length > 0) clusters.push(current);
  }
  return clusters;
}

function isWithinWorkWindow(event: NormalizedEvent, settings: RuleSettings): boolean {
  const date = new Date(event.timestamp);
  if (Number.isNaN(date.getTime())) return true;
  if (!settings.workDays.includes(date.getUTCDay())) return false;
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60;
  if (settings.workStart === settings.workEnd) return true;
  if (settings.workStart < settings.workEnd) {
    return hour >= settings.workStart && hour < settings.workEnd;
  }
  // Overnight window, for example 22:00 to 06:00.
  return hour >= settings.workStart || hour < settings.workEnd;
}

export function detectLeads(events: NormalizedEvent[], settings: RuleSettings): Lead[] {
  const sorted = sortedByTime(events);
  const leads: Lead[] = [];
  const windowMs = Math.max(1, settings.burstWindowMinutes) * 60_000;
  const burstThreshold = Math.max(2, settings.burstThreshold);
  const ftsThreshold = Math.max(2, settings.failureThenSuccessThreshold);

  // 1 and 2. Bursts, and bursts across many accounts.
  const successByIp = new Map<string, NormalizedEvent[]>();
  for (const event of sorted) {
    if (event.action !== 'login_success' || !event.sourceIp) continue;
    const list = successByIp.get(event.sourceIp) ?? [];
    list.push(event);
    successByIp.set(event.sourceIp, list);
  }

  burstClusters(
    sorted.filter((event) => event.action === 'login_failure'),
    windowMs,
  ).forEach((cluster, index) => {
    const ip = cluster[0].sourceIp;
    const accounts = uniqueSorted(cluster.map((event) => event.account));
    const isSpray = accounts.length >= 3;
    if (cluster.length < burstThreshold && !isSpray) return;
    const followOn =
      ip && successByIp.get(ip)
        ? successByIp
            .get(ip)!
            .filter(
              (event) =>
                event.timestamp >= cluster[cluster.length - 1].timestamp &&
                event.timestamp <= cluster[cluster.length - 1].timestamp + windowMs,
            )
            .slice(0, 3)
        : [];
    const evidence = [...cluster, ...followOn];
    const source = ip || cluster[0].account || 'unknown source';
    const windowMinutes = Math.round((cluster[cluster.length - 1].timestamp - cluster[0].timestamp) / 60_000);
    leads.push(
      makeLead({
        ruleId: isSpray ? 'password-spray' : 'login-burst',
        index,
        title: isSpray
          ? `Failures across ${accounts.length} accounts from ${source}`
          : `${cluster.length} failed logins from ${source}`,
        hypothesis: isSpray
          ? `One source tried several accounts in ${windowMinutes || 1} minutes. This may be password spraying, or shared NAT or automation.`
          : `One source produced ${cluster.length} failed logins in ${windowMinutes || 1} minutes. This may be guessing, a stale credential, or a user error.`,
        severity: isSpray ? 'high' : 'medium',
        events: evidence,
        rationale: `${cluster.length} ${
          isSpray ? `failed logins for ${accounts.length} accounts (${accounts.join(', ')})` : 'failed logins'
        } from ${source} within ${windowMs / 60_000} minutes. Rule threshold is ${burstThreshold} failures.`,
        nextChecks: isSpray
          ? [
              'Check whether the source IP belongs to a proxy, VPN or office egress.',
              'Ask the account owners whether they were active at that time.',
              'Look for a successful login from this IP after the failures.',
            ]
          : [
              'Check whether the account owner was travelling or used a stale password.',
              'Check whether the source IP is known for this account.',
              'Look for a later success and what happened in that session.',
            ],
      }),
    );
  });

  // 3. Failures then success per account.
  const failuresByAccount = new Map<string, NormalizedEvent[]>();
  const successesByAccount = new Map<string, NormalizedEvent[]>();
  for (const event of sorted) {
    if (!event.account) continue;
    if (event.action !== 'login_failure' && event.action !== 'login_success') continue;
    const key = event.account.toLowerCase();
    const index = event.action === 'login_failure' ? failuresByAccount : successesByAccount;
    const list = index.get(key) ?? [];
    list.push(event);
    index.set(key, list);
  }
  let ftsIndex = 0;
  for (const failures of failuresByAccount.values()) {
    let run: NormalizedEvent[] = [];
    const flush = () => {
      if (run.length < ftsThreshold) return;
      const lastFailure = run[run.length - 1];
      const success = (successesByAccount.get(lastFailure.account.toLowerCase()) ?? []).find(
        (event) =>
          event.timestamp >= lastFailure.timestamp &&
          event.timestamp <= lastFailure.timestamp + windowMs &&
          (!lastFailure.sourceIp || !event.sourceIp || event.sourceIp === lastFailure.sourceIp),
      );
      if (!success) return;
      const account = lastFailure.account;
      leads.push(
        makeLead({
          ruleId: 'failure-then-success',
          index: ftsIndex,
          title: `${run.length} failures then success for ${account}`,
          hypothesis: `The account ${account} failed ${run.length} times and then logged in. This may be a guessed password or a user who finally typed it correctly.`,
          severity: 'critical',
          events: [...run, success],
          rationale: `${run.length} failed logins for ${account} from ${
            lastFailure.sourceIp || 'an unknown source'
          }, followed by a success at ${new Date(success.timestamp)
            .toISOString()
            .slice(11, 19)} UTC. Threshold is ${ftsThreshold} failures within ${windowMs / 60_000} minutes.`,
          nextChecks: [
            'Check the session that followed the success: processes, network and file access.',
            'Confirm with the account owner whether this login was expected.',
            'Check whether the source IP is shared or belongs to an unfamiliar network.',
          ],
        }),
      );
      ftsIndex += 1;
    };
    for (const event of failures) {
      if (run.length === 0) {
        run.push(event);
        continue;
      }
      if (event.timestamp - run[run.length - 1].timestamp <= windowMs) {
        run.push(event);
      } else {
        flush();
        run = [event];
      }
    }
    flush();
  }

  // 4. Group and privilege changes.
  const privilegeEvents = sorted.filter(
    (event) =>
      event.action === 'group_change' ||
      event.action === 'privilege' ||
      /(added to .*(admin|administrator|domain admins|sudoers)|member added to .*group|granted .*privilege)/i.test(
        event.message,
      ),
  );
  const byAccount = new Map<string, NormalizedEvent[]>();
  for (const event of privilegeEvents) {
    const key = event.account || event.host || 'unknown account';
    const list = byAccount.get(key) ?? [];
    list.push(event);
    byAccount.set(key, list);
  }
  let privilegeIndex = 0;
  for (const [account, events] of byAccount) {
    leads.push(
      makeLead({
        ruleId: 'new-privilege',
        index: privilegeIndex,
        title: `Privilege change for ${account}`,
        hypothesis: `${account} appears in ${events.length} privilege or group change event(s). This may be a planned change or an attacker adding access.`,
        severity: 'high',
        events,
        rationale: `Events matched group or privilege actions, or text like "added to". Accounts and hosts in the evidence: ${uniqueSorted(
          events.map((event) => event.account || event.host),
        ).join(', ')}.`,
        nextChecks: [
          'Check who approved the change and whether a ticket exists.',
          'Find the session that made the change and the source host or IP.',
          'Review what the account did after the change.',
        ],
      }),
    );
    privilegeIndex += 1;
  }

  // 5. Rare processes (one occurrence in this dataset).
  const processCounts = new Map<string, NormalizedEvent[]>();
  for (const event of sorted) {
    if (!event.process || event.process.trim().length < 3) continue;
    const key = event.process.toLowerCase();
    const list = processCounts.get(key) ?? [];
    list.push(event);
    processCounts.set(key, list);
  }
  const rare = Array.from(processCounts.entries())
    .filter(([, events]) => events.length === 1)
    .map(([, events]) => events[0])
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(0, 8);
  rare.forEach((event, index) => {
    leads.push(
      makeLead({
        ruleId: 'rare-process',
        index,
        title: `Rare process: ${event.process}`,
        hypothesis: `${event.process} ran once in this dataset${
          event.host ? ` on ${event.host}` : ''
        }. This may be normal, or it may be unusual execution worth a check.`,
        severity: 'medium',
        events: [event],
        rationale: `The process name "${event.process}" has a count of 1 in the imported events. Rarity is measured only against this dataset.`,
        nextChecks: [
          'Check the binary path, hash and signer.',
          'Check the parent process and the account that launched it.',
          'Look for network connections or file changes in the same minute.',
        ],
      }),
    );
  });

  // 6. Successful logins outside the configured work window.
  const offHoursByAccount = new Map<string, NormalizedEvent[]>();
  for (const event of sorted) {
    if (event.action !== 'login_success' || !event.account) continue;
    if (isWithinWorkWindow(event, settings)) continue;
    const key = event.account.toLowerCase();
    const list = offHoursByAccount.get(key) ?? [];
    list.push(event);
    offHoursByAccount.set(key, list);
  }
  let offIndex = 0;
  for (const events of offHoursByAccount.values()) {
    const account = events[0].account;
    leads.push(
      makeLead({
        ruleId: 'off-hours',
        index: offIndex,
        title: `Off-hours login for ${account}`,
        hypothesis: `${account} logged in ${events.length} time(s) outside the work window. This may be on-call work, another time zone, or suspicious access.`,
        severity: 'low',
        events,
        rationale: `Successful logins outside ${String(settings.workStart).padStart(2, '0')}:00–${String(
          settings.workEnd,
        ).padStart(2, '0')}:00 UTC on the selected weekdays. Timestamps are treated as UTC.`,
        nextChecks: [
          'Check the account owner’s work pattern and time zone.',
          'Check the source IP and host.',
          'Look for changes or data access in the same session.',
        ],
      }),
    );
    offIndex += 1;
  }

  return sortLeads(leads);
}

/** Map each event id to the leads that cite it. */
export function buildEvidenceIndex(leads: Lead[]): Record<string, string[]> {
  const index: Record<string, string[]> = {};
  for (const lead of leads) {
    for (const eventId of lead.eventIds) {
      const list = index[eventId] ?? [];
      list.push(lead.id);
      index[eventId] = list;
    }
  }
  return index;
}

export function leadsForEvent(leads: Lead[], eventId: string): Lead[] {
  return leads.filter((lead) => lead.eventIds.includes(eventId));
}
