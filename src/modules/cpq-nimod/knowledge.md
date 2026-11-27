# Salesforce CPQ - NIMOD (New Installation & Modernization)

<!--
  This file is the "business brain" the AI reads before every step.
  Write it like you would brief a new tester. The more precise it is, the fewer AI mistakes and the
  lower the cost. Business users can edit this without touching code. Lines marked TODO need input.
-->

## What NIMOD is
NIMOD is the business division for **NI = New Installation** (new elevators/escalators) and
**MOD = Modernization** (replacing or upgrading existing equipment). MOD quotes come in two kinds:
on-portfolio (e.g. MOD-T products) and off-portfolio (e.g. MOD-R products).
Sales users create quotes in Salesforce from an Opportunity. Product configuration happens in
**Camos**, which Salesforce opens in a **pop-up window**. Prices and conditions come back from SAP.

## Application
- App: **New CRM Sales App**. If the home page is a different app, open the App Launcher (9 dots
  icon, top left), search "NewCRM Sales" and click the app.
- Main objects: Opportunity -> Quote -> Quote Line Items (QLI). Quote related tabs include
  **Details**, **Project Tree Visualization**, **Parties Involved**, **Quote Line Items**, **Pricing**.

## Typical NI/MOD quote flow
1. Open the Opportunities tab and click the opportunity named in the test data
   (list view "Recently Viewed", or use global search).
2. Click **Create Quote**. Fill the Quote Information section (Quote Name, Quote Description,
   Exp. Cust. Handover Date) and **Save**. A new quote opens with Quote Status "In Progress".
3. **Parties Involved** tab: shows parties inherited from the Opportunity, e.g. "E: Sold-To Party",
   "E: Bill-To Party", "E: Payer", "Ship-To Party", "I: Sales Employee", "I: Sales Assistant/PM".
   "E:" = external party, "I:" = internal party. "Create Quote Party" adds more roles.
4. **Quote Line Items** tab: **+ Add Product** opens Product Selection. "Select an Option" under the
   products catalogue lists product types (Commodity, Custom Modular, Custom Design, NGC Group,
   Escalator ANC, Escalator). Pick one and **Save**. Wait for the spinner; a line number appears
   (100, 200, ...).
5. New lines are initially **inconsistent/incomplete**. The **gear icon** in the Actions column of a
   root item opens the Camos configuration pop-up. Configure, then **Finalize** (or **Save** for NGC
   groups). The configuration must become consistent (green).
6. **Pricing** tab (beside Quote Line Items): header-level pricing and the Power pricing component.
   Condition types: YILP BLP EOS, YLPT BLP LSM, YPL1 BLP Total, YD04 Delta BLP Total,
   YDP4 Delta BLP %, PN00 Net Sales Price, YTAX Total Taxes, YSPT Sales Price incl. Tax.
   Amounts are in CHF or %.
7. Item pricing: in the QLI Actions column, the down arrow next to the Edit icon has a **Pricing**
   action. Pricing is only on top (product) level, not on root or sub-items.

## Camos configurator (pop-up)
- It opens in a separate window; the framework switches to it automatically and returns to
  Salesforce when it closes. If it is still open after Finalize, look at "Open windows" and switch back.
- TODO (VJ): the main screens/fields in Camos for VC/IPC and NGC (e.g. how to add a Duplex group with
  S3000 and S5000), and what "consistent" looks like on screen.

## Salesforce Lightning tips
- Lookup fields: type the value, wait for the dropdown, then click the matching option.
- Picklists (comboboxes): click the field, then click the option by its label.
- Date fields accept the user's locale format; prefer the date picker if typing fails.
- After Save, a green toast confirms success; a red toast or "Review the errors on this page" means failure.
- Spinners mean the page is busy. Do not act until they are gone.

## Safety rules for testing
- Use only records named in the test data (they usually contain SMOKETEST / DONOTUSE).
- Never "Set To Won" or submit real orders unless the step explicitly says so and the org is not
  production.

## Test data conventions
- Credentials and environment values are available as placeholders, e.g. {{SF_USERNAME}}. Use the
  placeholder text exactly; the framework fills the real value.
- When a step says "e.g. 100", treat it as an example, not an exact expected value.
