# Security policy

## Reporting a vulnerability

Do not open a public issue for a security problem.

Contact the maintainers privately through the repository's security advisory feature (GitHub
"Report a vulnerability") or the contact address listed for the project owner. Include:

- affected version or commit;
- reproduction steps and a minimal input file if relevant;
- impact, especially any way to escape rendering, execute imported content, or exfiltrate data;
- your contact details.

We aim to acknowledge reports within five working days and to agree on a disclosure timeline after
triage. Please give us time to fix the issue before public disclosure.

## Scope

LogSleuth parses untrusted log files in the browser. Relevant issues include:

- cross-site scripting or HTML injection from imported fields;
- unintended network requests that carry imported data;
- report export that executes or injects content;
- denial of service from crafted files that bypass the event limit;
- exposure of local case data to other origins or users.

Out of scope: the accuracy of heuristics, missing detections, and the limits already documented in the
README. LogSleuth is an investigation aid, not a security boundary for hostile files beyond safe text
handling.

## Secure use

- Run LogSleuth on a trusted workstation and browser profile. The app has no server component.
- Logs stay in tab memory; settings, notes, bookmarks and case metadata are in `localStorage`.
  Export and clear the session when you finish.
- Imported content is displayed as text and is never executed. Do not paste logs into other tools that
  render HTML without escaping.
- Use the tool only on data and systems you are authorized to analyze. It includes no offensive
  capability.
