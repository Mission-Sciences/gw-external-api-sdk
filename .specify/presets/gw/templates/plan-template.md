
## Cross-repo order

<!--
  Copy the order from the spec's "Affected repositories" table and state, per repository, what
  must be merged and published before the next one starts. Delete this section's table rows
  (keep the heading and write "Single repository") when only one repository is affected.
-->

| Order | Repository | Lands before next step | Publish / sync obligation |
|-------|------------|------------------------|---------------------------|
| 1 | [repository] | [PR merged / package published / pact published] | [npm publish @gw/<pkg>; pact consumer contract; gw-e2e api/** helpers] |
