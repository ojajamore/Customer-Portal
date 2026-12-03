# Nigeria Data Protection Law Research — D3

**Research date:** 2026-11-26  
**Question:** Which data-protection law should decision `D3` record for the small store pilot in Nigeria?  
**Scope:** Anonymous, no-account shopper feedback portal; public `*.pages.dev` customer surface; tailnet-only admin surface; no name, email, phone, device ID or IP stored in the application database (`plan/DECISIONS.md` D5).  
**Status:** Complete; adopted into `plan/DECISIONS.md` D3 on 2026-11-26.

## Recommendation

Record the **Nigeria Data Protection Act 2023 (Act No. 37)** as the operative law, supplemented by the **Nigeria Data Protection Act — General Application and Implementation Directive (GAID) 2025**. The NDPA is the primary statute; the GAID is NDPC subsidiary legislation that explains and implements it, and the NDPA prevails if they conflict. [S1: ss. 1–2, 61–63, 66; S2: Arts. 1(2), 3(1); S3: p. 20]

The regulator is the **Nigeria Data Protection Commission (NDPC)**, established by the NDPA and mandated to oversee implementation of the Act. [S1: ss. 1(1)(g), 4; S4; S5]

The **Nigeria Data Protection Regulation (NDPR) 2019** is not the current operative instrument: GAID Article 3(3) says NDPC ceased to apply the NDPR 2019 as a legal instrument for regulating data privacy and protection on issuance of the GAID. The NDPR remains relevant only to things done under it before that issuance, by way of transition. [S1: s. 64; S2: Art. 3(3)]

No enacted 2026 replacement or amendment of the NDPA was identified in the official NDPC or National Assembly material checked. NDPC's 2025 Annual Report, published in 2026, still presents the NDPA 2023 as the governing framework and the GAID 2025 as its implementation directive. An NDPA Amendment Bill, HB.2436, appears only as a First Reading item in the House of Representatives Order Paper of 23 July 2025. [S3: p. 20; S6]

## Paste-ready `D3` answer

> Recorded law: **Nigeria Data Protection Act 2023 (Act No. 37), supplemented by the NDPC General Application and Implementation Directive (GAID) 2025**; the NDPC ceased to apply NDPR 2019 as the operative instrument when the GAID was issued, and the NDPA prevails over inconsistent laws. The regulator is the **Nigeria Data Protection Commission (NDPC)**. For the anonymous, no-account feedback portal, consent is a valid lawful basis only for personal data that may appear in free text or images; the notice must state purpose, retention and removal by reference, and consent must be affirmative, informed, specific and as easy to withdraw as to give. Because no identifiers or contact fields are stored, withdrawal and erasure can only be honoured through a working non-identifying reference mechanism; if that mechanism cannot delete the record, the service must not claim an individual-rights process. Status: **Closed**.

## Findings

### 1. Operative law in 2026

| Finding | Evidence |
|---|---|
| The NDPA is Act No. 37, published in Official Gazette No. 119 of 1 July 2023, with commencement dated 12 June 2023. | [S1: gazette cover and Act title] |
| It applies to processing of personal data where the controller/processor is domiciled, resident in or operating in Nigeria, where processing occurs in Nigeria, or where a non-Nigerian controller/processor processes personal data of a data subject in Nigeria. | [S1: s. 2; S5] |
| The NDPA prevails over inconsistent laws or enactments relating to personal data. | [S1: s. 63; S2: Art. 3(1)] |
| GAID 2025 was issued on 20 March 2025 and came into force on 19 September 2025 after a six-month gestation period. | [S2: title/Art. 3; S3: p. 20] |
| If the NDPA and GAID conflict, the NDPA prevails. | [S2: Art. 1(2), Art. 3(2)] |

### 2. NDPR 2019 status

| Finding | Evidence |
|---|---|
| On issuance of the GAID, NDPC ceased to apply NDPR 2019 as a legal instrument for regulating data privacy and protection. | [S2: Art. 3(3)] |
| That cessation does not affect anything done under the NDPR before issuance of the GAID. | [S2: Art. 3(3), relying on NDPA s. 64] |
| Existing NITDA/Nigeria Data Protection Bureau instruments carried over under NDPA s. 64(2)(f) only until they expire or are repealed, replaced, reassembled or altered. | [S1: s. 64(2)(f); S2: Art. 3(3)] |

Practical reading for this pilot: use NDPA 2023 + GAID 2025 as the controlling framework. Do not cite NDPR 2019 as the current legal basis for a new 2026 pilot.

### 3. Regulator

The NDPA establishes the Nigeria Data Protection Commission as a body corporate and gives it the objective of supervising data controllers and data processors. The NDPC's official site says the Act was signed into law on 12 June 2023 and established the Commission with a mandate to oversee implementation of the NDP Act. The official FAQ also states that sector-specific regulators do not displace the NDP Act: "NDP Act covers all sectors and all aspects of data privacy." [S1: ss. 1(1)(g), 4; S4; S5]

### 4. Is consent a valid basis for anonymous shopper feedback?

**Yes, for any personal data that is actually processed, but it is not a substitute for data minimisation.**

- The NDPA defines consent as a "freely given, specific, informed, and unambiguous indication" by statement or affirmative action. [S1: s. 65]
- Consent is an express lawful basis: processing is lawful where the data subject has given and not withdrawn consent for the specific purpose or purposes. [S1: s. 25(1)(a)]
- The controller bears the burden of proving consent; silence or inactivity is not consent; consent must be in clear and simple language, affirmative, not pre-selected, and may be written, oral or electronic. [S1: s. 26]
- The data subject must be told about the right to withdraw before consent is given, and withdrawal must be as easy as giving consent. [S1: ss. 26(4), 35]
- GAID Article 17 says it is prudent to prioritise the data subject's interest through informed consent, and requires a proper consent record and a clear option to accept or decline. [S2: Arts. 16–17]
- Consent is specifically required for direct marketing, sensitive personal data, incompatible further processing, processing a child's data, certain cross-border transfers, and solely automated decisions with legal or significant effects. This feedback portal is not inherently in those categories, but free text or images could still contain personal or sensitive data. [S2: Art. 18; S1: ss. 30, 41–43]

**Anonymous portal nuance:** If no information relating to an identifiable person is collected or retained, the NDPA's personal-data regime is not engaged because the Act applies to "personal data" and defines it by reference to an identified or identifiable individual. In practice, free-text feedback and photos can identify a shopper, so the safer position is to assume the NDPA applies to those submissions and rely on notice + affirmative consent-to-submit/processing, not a contact or marketing checkbox. [S1: ss. 2, 25, 65]

**Do not use a pre-ticked consent box.** The approved "notice and consent" line should be an affirmative action, separate from any contact permission, with no silence, inactivity or scroll-by conduct treated as consent. [S1: s. 26; S2: Art. 17(8)–(9)]

### 5. Retention, removal and anonymity implications

| Implication | Evidence / project effect |
|---|---|
| Personal data must be collected for specified, explicit and legitimate purposes and retained no longer than necessary for the lawful basis. | [S1: s. 24(1)(b), (d)] |
| The privacy notice must state the specific lawful basis, purposes, recipients, rights, retention period and right to complain to NDPC. | [S1: s. 27] |
| Data subjects have rights to information, access, correction/deletion, erasure without undue delay, restriction and objection. A controller must erase personal data without undue delay when it is no longer necessary or there is no other lawful basis to retain it. | [S1: ss. 34–36] |
| Withdrawal of consent does not invalidate processing before withdrawal, but the controller must honour withdrawal going forward. | [S1: s. 26(5), s. 35] |
| GAID restates storage limitation as an obligatory principle and says that where no statutory time-bound obligation exists, storage should lapse no later than six calendar months after the original purpose is accomplished. | [S2: Arts. 15, 49(3)] |
| GAID Schedule 1 requires a clear retention policy, minimum data for record purposes, destruction or irreversible de-identification of residue, and communication of the retention policy to data subjects. | [S2: Schedule 1, p. 61] |
| D4's 24-month submission, 12-month image and 30-day spam periods should be documented as the active review period for the stated purpose and reviewed if the purpose ends earlier. Nightly purge supports the NDPA/GAID erasure and storage-limitation duties. | `plan/DECISIONS.md` D4; `plan/SECURITY_REVIEW.md` line 49; [S1: s. 24; S2: Art. 49] |
| Strict anonymity means no contact-based DSAR, withdrawal or erasure process is possible. The privacy notice already relies on "removal by reference"; that reference path must actually be able to locate and delete the record, or the notice must stop promising removal. No name, email, phone, device ID or IP should be added to enable rights handling. | `plan/DECISIONS.md` D5; `plan/SECURITY_REVIEW.md` lines 45–49; [S1: ss. 27, 34–35] |

## Limitations

- This is research for a product decision, not a substitute for advice from qualified Nigerian counsel.
- The no-enacted-amendment conclusion is limited to official NDPC and National Assembly material available by 2026-11-26. It should be rechecked immediately before any non-pilot launch.
- Transient IP processing by Cloudflare/Tailscale and any cross-border transfer of personal data are outside the "no IP in database" design but should be covered in the privacy notice and, if personal data is transferred from Nigeria, checked against NDPA ss. 41–43 and GAID Article 45. [S1: ss. 41–43; S2: Art. 45; S5]

## Sources

- [S1] Nigeria Data Protection Commission, **Nigeria Data Protection Act 2023**, Official Gazette No. 119, Lagos, 1 July 2023, Government Notice No. 82, Act No. 37, pp. A719–A758. https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf — accessed 2026-11-26.
- [S2] Nigeria Data Protection Commission, **Nigeria Data Protection Act (NDP Act) 2023 General Application and Implementation Directive (GAID) 2025**, NDPC/NDP ACT-GAID/01/2025. https://ndpc.gov.ng/wp-content/uploads/2025/03/NDP-ACT-GAID-2025-MARCH-20TH.pdf — accessed 2026-11-26.
- [S3] Nigeria Data Protection Commission, **Nigeria Data Protection Commission Annual Report 2025**, especially p. 20. https://ndpc.gov.ng/wp-content/uploads/2026/06/NDPC-Annual-Report-2025-1.pdf — accessed 2026-11-26.
- [S4] Nigeria Data Protection Commission, **About Us / Who we are**. https://ndpc.gov.ng/about-us — accessed 2026-11-26.
- [S5] Nigeria Data Protection Commission, **Frequently Asked Questions**. https://ndpc.gov.ng/faqs — accessed 2026-11-26.
- [S6] House of Representatives, Federal Republic of Nigeria, **Order Paper, Wednesday, 23 July 2025**, First Reading item 29: Nigeria Data Protection Act (Amendment) Bill, 2025 (HB.2436). https://nass.gov.ng/documents/download/11206 — accessed 2026-11-26.
