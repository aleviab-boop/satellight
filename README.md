# Space PV Research Lab

A local workbench for comparing published solar-cell material recipes and calculating their reported outputs.

## Paper-backed iteration sequence

Click **Run next research iteration**. The simulator advances through three distinct studies, saves each result with its source and timestamp, and stops after the verified cases are used. It does not repeat a run or invent a material blend.

1. **Perovskite composition change — electron exposure.** Compare the published 1.68 eV and 1.72 eV top-cell recipes: Cs₀.₂₂FA₀.₇₈Pb(I₀.₈₅Br₀.₁₅)₃ versus Cs₀.₂₂FA₀.₇₈Pb(I₀.₈Br₀.₂)₃. Bromide rises by 5 percentage points and iodide falls by 5. Reported retention changes from 73% to about 80% after the specified 1 MeV electron test. Because a matched AM0 efficiency is unavailable for the lower-bandgap variant, compare their radiation result on a normalized 1 W basis (0.73 W vs 0.80 W). For the 1.72 eV cell only, the study also reports a 27.49% AM0 efficiency, 1,353 W/m² illumination and a 12.56 cm² area. The calculator derives 0.46716 W BOL and 0.37373 W after electron exposure. A separate proton exposure leaves 0.43446 W. A partial quantified-layer mass floor is reported; it is not total cell mass. Source: [Radiation-resilient 1.72 eV perovskite / p-Si tandem](https://pmc.ncbi.nlm.nih.gov/articles/PMC13418752/) and [NIST silicon density standard](https://tsapps.nist.gov/srmext/certificates/archives/1840.pdf).

2. **Bottom-cell substitution — proton exposure.** Hold the top-cell perovskite composition fixed and compare a CIGS bottom absorber (Cu(In,Ga)Se₂) with a crystalline-silicon heterojunction bottom cell. Under the paper's same 68 MeV proton exposure, the CIGS tandem output changes from about 202 to 173 W/m² (about 85.6% retained), while the silicon heterojunction tandem changes from about 257 to 4 W/m² (about 1.6% retained). These are measurements for the specific devices in the paper, not a universal prediction that one technology is always better. Source: [Proton radiation hardness of perovskite tandem photovoltaics](https://pmc.ncbi.nlm.nih.gov/articles/PMC7238692/).

3. **Tandem-stack comparison — proton exposure.** Compare a published all-perovskite two-junction tandem with a commercial III–V three-junction / germanium reference under the same 68 MeV proton test at 1 × 10¹³ protons/cm². The paper reports less than 6% degradation for the all-perovskite device (at least 94% retained), versus more than 22% degradation for the commercial reference (less than 78% retained). For clarity, the simulator normalizes both to a 1 W start: at least 0.94 W versus less than 0.78 W remains. The compared commercial stack is not a disclosed full recipe, and matched mass data are unavailable, so the app does not report a mass or W/kg winner. Source: [Proton-radiation-tolerant all-perovskite multijunction solar cells](https://doi.org/10.1002/aenm.202102246).

Each iteration has its own source, stack description, test condition, calculation and plain-language conclusion. Electron and proton studies are not pooled into one ranking because the exposure conditions differ. If you want more iterations, add another study only when it reports a distinct material change and enough comparable measurements.

## AI mixture hypotheses

The Simulator also has a separate **Suggest new mixture ideas** action. It uses Groq to brainstorm three hypothetical compositions, records them in that browser, and asks the model to state the ratio basis, uncertainties and validation checks. These ideas are not measured recipes: the app does not assign them efficiency, radiation-retention, mass or watt outputs. Use sourced or experimental properties before calculating a performance comparison. The API key stays server-side as `GROQ_API_KEY`.

## Scientific boundaries

This is a paper-based screening calculator, not a chemistry optimizer or full device simulator. It recalculates published results; it does not synthesize a mixture, predict new chemistry, derive radiation damage from orbit or shielding, or establish flight performance. Temperature, total cell mass and specific power remain unknown when the study does not provide sufficient matched data. The reported radiation results are laboratory exposures, not spacecraft mission forecasts.

The **Mission study** page is separate from this iteration sequence. It can record a mission scenario and apply an imported, matching exposure/retention value, but orbit, duration and shielding entries do not themselves calculate particle transport or damage. Use a tool such as [ESA SPENVIS](https://spenvis.ssa-swe.eu/) for a mission radiation analysis and validate material/device behavior with appropriate experiments and models.

## Running locally

Node.js 18 or newer is required. No npm install is needed. Run `node server.js` and open http://localhost:4173. The fixed paper calculations need no API key. AI mixture suggestions require a Groq key in a private `.env` locally or in Vercel Environment Variables in production. Never commit `.env` or put a secret in browser JavaScript or a public ZIP. A key pasted into chat should be revoked and replaced before use.
