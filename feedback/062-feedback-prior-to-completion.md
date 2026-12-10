see @gw-trace-export-2025-12-09.json for the trace of the queries

Since spinning up the new General Wisdom live site and running end-to-end person and company investigations against the live API, here is everything else we have learned that may be useful for Program 062 and the upcoming Playbooks release:

1. Directions ranking and vertical-mismatch noise (reinforces Item 8 in 062)


On a standard US technology company prompt (“Olive AI, formerly at 99 East Main Street, Columbus Ohio...”), /v1/directions returned a large set of unrelated niche and foreign-country scrapers alongside the core sources — including FMCSA Trucking/DOT Lookup, five separate IRS 990 / nonprofit / charity scrapers (GuideStar, ProPublica, Charity Navigator), supply-chain scrapers (GlobalSources, ImportYeti, Made-in-China, Europages), Metal-Archives (heavy metal bands), OpenTable, Rappi, Wolt, German/Austrian/Italian Yellow Pages (11880.com, Herold.at, Gelbe Seiten, PagineGialle), US state contractor registries (AR, MN, OR, AL), and for the location entities, Starbucks, Hiking Project, Surfline surf forecasts, Japanese apartment rent scrapers, and USGS river streamflow APIs.
We had to build a fairly extensive client-side allow/deny filter to keep those from auto-running and returning zero records. Better domain/entity-type filtering and general-vs-niche ranking in /v1/directions will be a huge quality win.


2. Hardcoded example locations leaking into flattenedParameters


Several confirmed templates returned by /v1/directions carry hardcoded sample cities from the actor’s default schema that contradict the prompt — for example, location: "Austin, TX" (Yelp and Electrician scrapers), location: "New York, NY" (Superpages), location: "Berlin" (11880.com), city: "Olomouc" (Mapy.com), and location: "Roma" (PagineGialle), even when the prompt explicitly specifies Columbus, Ohio.


3. Multi-part addresses split into separate entities in /v1/entities/identify


An address like “99 East Main Street, Columbus Ohio” resolves into two independent location entities (99 East Main Street and Columbus Ohio) with no parent/child relationship. That caused /v1/directions to generate separate location-only templates for the street address alone, and meant downstream organization queries did not receive the city/state context.
Passing detected location context (city/state/country) into organization and people templates when present in the prompt would help prevent namesake collisions (for example, both People Data Labs and GraphIQ returned an active Olive AI Limited in London, UK and a 2024 voice-AI startup rather than the Columbus, Ohio healthcare company).


4. Estimate-passes / Submit-fails on Apify runActor datasets (reinforces Items 1–3 in 062)


In production, we repeatedly saw POST /v1/queries/estimate succeed while POST /v1/queries failed with HTTP 502: upstream returned HTTP 422 on OpenCorporates, LinkedIn Profile Detail, Skip Trace, Maigret Username Check, and Apify Google scrapers whenever an unbound runActor parameter did not match the actor’s exact input field names. Exposing actor input schemas and surfacing upstream 422 validation details in 062 will eliminate almost all of that trial-and-error.


5. Provider-specific result envelopes on GET /v1/queries/:id/results


Each provider currently returns a different nested structure inside results[0], requiring provider-specific unwrapping on the client:
People Data Labs: results[0].data[]
Serper Google Search: results[0].organic[] (and results[0].images[] for googleImages)
Apify Google Scrapers: results[0].organicResults[]
GraphIQ Knowledge Graph: results[0].entities[]

Documenting or exposing a lightweight result-path hint in the dataset/operation metadata would make generic client rendering much simpler.


6. PDL 404 “no match” semantics and duplicate person rows


People Data Labs returns a 404 error (“No records were found matching your search”) rather than a 200 with an empty array, so clients have to special-case that error as a clean no-match rather than a failed query.
PDL personSearch also occasionally returns duplicate records for the same individual (same LinkedIn URL under two locations), so clients need to deduplicate by normalized name and LinkedIn handle.


7. What has been rock-solid in production


Serper Google Search (googleSearch and googleImages), People Data Labs (personSearch and companySearch via SQL), GraphIQ Knowledge Graph (Search_People, Search_Organizations, and Search_News), and verified Apify actors once their exact schemas are bound (LinkedIn Profile Search By Name and Skip Trace $6.5/1K People Search) have all run fast and reliably end-to-end.


