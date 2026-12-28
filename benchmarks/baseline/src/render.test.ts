import { describe, expect, it } from "vitest";
import { CANVAS_TEXT_HOOK, chooseSelects, GATE_TICK, gridHeaders, isNextStep, filterReveal, findButtonTabs, launch, shoot, readChartText, revealSweep, stepThrough, valueFor } from "./render.ts";
import { measureInPage } from "./probe.ts";
import { figureWithUnit } from "./evalkit.ts";
import { compact, funnelStages, threeSteps } from "./holdout.ts";
import { allSaid, fieldCount } from "./evalkit.ts";
import { emptyProbe } from "./probe.ts";

describe("stepping through a form", () => {
  it("presses buttons that move a form on", () => {
    for (const label of ["Next", "Continue", "Continue to review", "Review my answers", "Proceed"]) expect(isNextStep(label), label).toBe(true);
  });
  it("never presses one that goes back, edits or cancels", () => {
    for (const label of ["Back", "Previous", "Edit answers", "Cancel", "Choose"]) expect(isNextStep(label), label).toBe(false);
  });
});

describe("the value a form field is given", () => {
  const today = new Date("2028-05-10T12:00:00Z");
  it("gives digits to a field that asks for digits, so a form that checks its input lets it through", () => {
    expect(valueFor("text  customerId Customer ID (required)", "Digits only.", "", "", today)).toMatch(/^\d+$/);
    expect(valueFor("text", "", "[0-9]{6}", "", today)).toMatch(/^\d+$/);
    expect(valueFor("text", "", "", "numeric", today)).toMatch(/^\d+$/);
    expect(valueFor("text Fee amount", "", "", "", today)).toBe("25");
  });
  it("keeps what it gave before for the rest", () => {
    expect(valueFor("email", "", "", "", today)).toContain("@");
    expect(valueFor("text Mobile phone", "", "", "", today)).toBe("5550100123");
    expect(valueFor("number Guests", "", "", "", today)).toBe("1");
    expect(valueFor("date Supplier's new promised date", "", "", "", today)).toBe(new Date(today.getTime() + 30 * 86_400_000).toISOString().slice(0, 10));
    expect(valueFor("text Full name", "", "", "", today)).toBe("Sam");
    expect(valueFor("date Birthday", "", "", "", today)).toBe("1990-05-17");
  });
  it("gives a recent date to a date that is not a birthday", () => {
    expect(valueFor("date Transaction date", "", "", "", today)).toBe("2028-05-03");
    expect(valueFor("text Date charged (YYYY-MM-DD)", "", "", "", today)).toBe("2028-05-03");
    expect(valueFor("date feeDate Date the fee was charged", "", "", "", today)).toBe("2028-05-03");
  });
});

describe("checks that read what a page shows", () => {
  it("accepts three numbered steps, three step headings or the word step", () => {
    const p = { ...emptyProbe(), text: "How to switch\n1. Choose your account\nPick one.\n2. Open it\nTell us.\n3. Move your money\nDone." };
    expect(threeSteps(p)).toBe(true);
    expect(threeSteps({ ...emptyProbe(), headings: { h1: 0, h2: 0, h3: 3 } })).toBe(true);
    expect(threeSteps({ ...emptyProbe(), text: "Step 1 and step 2 and step 3" })).toBe(true);
    expect(threeSteps({ ...emptyProbe(), text: "1. Choose\n2. Open" })).toBe(false);
    expect(threeSteps({ ...emptyProbe(), text: "Open it today" })).toBe(false);
  });
  it("reads funnel stage names as the brief or the data gives them", () => {
    expect(funnelStages("Customers Eligible Offered Researched Worth suggesting")).toBe(true);
    expect(funnelStages("Customers Eligible Received Researche Worth sug")).toBe(true);
    expect(funnelStages("Customers Eligible Researched")).toBe(false);
  });
  it("reads a figure whose unit is in its label, and not a stray number near the word", () => {
    const days = figureWithUnit("35", "days?|d");
    expect(days.test("Lead time 35 days")).toBe(true);
    expect(days.test("Risk tier\nAverage lead time (days)\nB\n35")).toBe(true);
    expect(days.test("Lead time, days\n35")).toBe(true);
    expect(days.test("Lead time in days\n35")).toBe(true);
    expect(days.test("Average lead time (days)\nStd lead time\n35")).toBe(true);
    expect(days.test("Average lead time\n35")).toBe(false);
    expect(days.test("Average lead time (days)\nabout 35 parts are on order")).toBe(false);
    expect(days.test("Average lead time (days)\n1\n2\n3\n4\n5\n6\n7\n35")).toBe(false);
    expect(days.test("Open for 135 days")).toBe(false);
    expect(figureWithUnit("12\\.50?", "%").test("Rate (%)\n12.5")).toBe(true);
  });
  it("reads a figure written compactly", () => {
    expect(compact(102930.56).test("Total $102.9K")).toBe(true);
    expect(threeSteps({ text: "How it works\n1\nConnect your orders\nShare lines.\n2\nWe follow every part\nTracks.\n3\nYour buyers are warned\nBefore.", headings: { h1: 1, h2: 1, h3: 0 } } as never)).toBe(true);
    expect(threeSteps({ text: "Region\n1\n2\n3\nTotal", headings: { h1: 1, h2: 1, h3: 0 } } as never)).toBe(false);
    expect(compact(115312531.32).test("$115.3 million of parts")).toBe(true);
    expect(compact(115312531.32).test("$115.3 mn")).toBe(true);
    expect(compact(115312531.32).test("$1153 million")).toBe(false);
    expect(compact(102930.56).test("Total $103K")).toBe(true);
    expect(compact(102930.56).test("Total $102.93K")).toBe(true);
    expect(compact(102930.56).test("Total $102.4K")).toBe(false);
    expect(compact(2_300_000).test("$2.3M")).toBe(true);
  });
  it("counts the distinct fields over every step, and reads what the other choices revealed and what a chart drew", () => {
    const p = { ...emptyProbe(), fieldLabels: ["name", "email", "phone"], steps: [{ text: "", buttonTexts: [], optionTexts: [], fieldLabels: ["phone", "birthday"] }], revealed: "Callback window", chartText: "Eligible" };
    expect(fieldCount(p)).toBe(4);
    expect(allSaid(p)).toMatch(/Callback window/);
    expect(allSaid(p)).toMatch(/Eligible/);
  });
});

describe("measures taken in a real page", () => {
  const withPage = async (html: string, run: (page: import("playwright").Page) => Promise<void>) => {
    const browser = await launch();
    try {
      const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
      await context.addInitScript(CANVAS_TEXT_HOOK);
      const page = await context.newPage();
      await page.setContent(html);
      await run(page);
    } finally {
      await browser.close();
    }
  };
  it("does not count a label or choice the page hides", async () => {
    await withPage(`<label>Name <input name=n></label><div style="display:none"><label>Callback window <input name=cb></label></div><select><option>Choose</option><option>Alpha</option></select><select style="display:none"><option>Secret</option></select>`, async (page) => {
      const p = await page.evaluate(measureInPage);
      expect(p.optionTexts.join("|")).toContain("Alpha");
      expect(p.optionTexts.join("|")).not.toContain("Callback");
      expect(p.optionTexts.join("|")).not.toContain("Secret");
      expect(p.fieldLabels).toEqual(["name"]);
    });
  }, 60_000);
  it("reads what a canvas drew, whichever library drew it", async () => {
    await withPage(`<canvas id=c width=400 height=200></canvas><script>const x=document.getElementById("c").getContext("2d");x.fillText("Eligible",10,20);x.strokeText("Offered",10,40)</script>`, async (page) => {
      expect((await readChartText(page)).sort()).toEqual(["Eligible", "Offered"]);
    });
  }, 60_000);
  it("finds a field that shows only under one choice, and puts the first choice back", async () => {
    await withPage(`<select id=s onchange="document.getElementById('cb').style.display=this.value==='phone'?'block':'none'"><option value="">Choose</option><option value=branch>branch</option><option value=chat>chat</option><option value=phone>phone</option></select><label id=cb style="display:none">Callback window <input></label>`, async (page) => {
      const found = await revealSweep(page);
      expect(found.join("|")).toContain("Callback window");
      expect(await page.locator("#s").inputValue()).toBe("branch");
    });
  }, 60_000);
  it("applies one filter to find a clear control that shows only once filtered, then puts it back", async () => {
    const html = `<div><button aria-pressed=true>Order lines</button><button aria-pressed=false>Days of delay</button></div>
      <div id=f><button aria-pressed=false data-c=A>All causes</button><button aria-pressed=false data-c=Capacity>Capacity</button></div><div id=bar></div>
      <script>document.querySelectorAll('#f button').forEach(b=>b.onclick=()=>{const on=b.getAttribute('aria-pressed')==='true';b.setAttribute('aria-pressed',String(!on));document.getElementById('bar').innerHTML=on?'':'<span>Active filters</span><button>Clear all filters</button>'})</script>`;
    await withPage(html, async (page) => {
      const shown = await filterReveal(page);
      expect(shown.join("|")).toMatch(/Clear all filters/);
      expect(await page.locator("#bar button").count()).toBe(0);
      expect(await page.locator("[data-c=Capacity]").getAttribute("aria-pressed")).toBe("false");
    });
  }, 60_000);
  it("uses the first option of a filter select that is not All, and puts it back", async () => {
    const html = `<select id=s onchange="document.getElementById('bar').innerHTML=this.value==='all'?'':'<button>Reset</button>'"><option value=all>All programs</option><option value=cf>CF34</option></select><div id=bar></div>`;
    await withPage(html, async (page) => {
      expect((await filterReveal(page)).join("|")).toContain("Reset");
      expect(await page.locator("#s").inputValue()).toBe("all");
    });
  }, 60_000);
  it("reports nothing extra for a page whose filters show no clear control", async () => {
    await withPage(`<select><option>All</option><option>B</option></select><button>Go</button>`, async (page) => {
      expect((await filterReveal(page)).join("|")).not.toMatch(/clear|reset/i);
    });
  }, 60_000);
  it("counts the fields a step shows once the step before is filled in (a list that appears after a choice)", async () => {
    const html = `<div id=a><label>PO <input id=po></label><select id=s onchange="document.getElementById('l').style.display='block'"><option value="">Choose</option><option>A</option></select><ul id=l style="display:none"><li class=sf-rowlist-pressable>P1</li><li class=sf-rowlist-pressable>P2</li></ul><button onclick="a.style.display='none';b.style.display='block'">Next</button></div><div id=b style="display:none">Review</div>`;
    await withPage(html, async (page) => {
      const opened = await page.evaluate(measureInPage);
      expect(opened.textInputs + opened.selects + opened.radios).toBe(2);
      const { mostFields, filledSteps } = await stepThrough(page);
      expect(mostFields).toBe(3);
      expect(filledSteps[0]).toContain("P1");
      expect(opened.text).not.toContain("P1");
    });
  }, 60_000);
  describe("tabs drawn as plain buttons", () => {
    const panes = `<div id=main></div><script>const T={Overview:"O",Suppliers:"S",Parts:"P",Orders:"W"};function show(k){document.getElementById('main').innerHTML=Array.from({length:12},(_,i)=>'<p>'+T[k]+' line '+i+' with some words here</p>').join('')}show('Overview');document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{show(b.dataset.t);document.querySelectorAll('[data-t]').forEach(x=>x.classList.toggle('active',x===b))})</script>`;
    it("finds button-styled tabs, and the sweep opens them", async () => {
      const html = `<div class=hdr><button data-t=Overview class=active>Overview</button><button data-t=Suppliers>Suppliers</button><button data-t=Parts>Parts</button><button data-t=Orders>Orders</button></div>${panes}`;
      await withPage(html, async (page) => {
        expect(await findButtonTabs(page)).toEqual(["Overview", "Suppliers", "Parts", "Orders"]);
        expect(await page.locator("p").first().textContent()).toContain("O line");
      });
      const browser = await launch();
      try {
        const shot = await shoot(browser, { url: "data:text/html," + encodeURIComponent(html), out: "/private/tmp/claude-501/s/976610277364/scratchpad/tabshot.jpg" });
        expect(shot.probe.tabs).toBe(4);
        expect(shot.probe.tabTexts).toContain("Parts");
        expect(shot.probe.textAcrossTabs).toContain("P line 3");
        expect(shot.probe.textAcrossTabs).toContain("W line 3");
      } finally {
        await browser.close();
      }
    }, 90_000);
    it("finds links that swap the content too", async () => {
      await withPage(`<ul><li><a href="#" data-t=Overview>Overview</a></li><li><a href="#" data-t=Suppliers>Suppliers</a></li></ul>${panes}`, async (page) => {
        expect(await findButtonTabs(page)).toEqual(["Overview", "Suppliers"]);
      });
    }, 60_000);
    it("does not take a segmented metric toggle for tabs", async () => {
      await withPage(`<div><button aria-pressed=true onclick="document.getElementById('v').textContent='12'">Order lines</button><button aria-pressed=false onclick="document.getElementById('v').textContent='99'">Days of delay</button></div><span id=v>12</span>${panes}`, async (page) => {
        expect(await findButtonTabs(page)).toEqual([]);
      });
    }, 60_000);
    it("does not take pagination for tabs", async () => {
      await withPage(`<div><button>1</button><button>2</button><button>3</button><button>Next</button></div>${panes}<script>document.querySelectorAll('div > button').forEach(b=>b.onclick=()=>{document.getElementById('main').lastChild.textContent='changed '+b.textContent})</script>`, async (page) => {
        expect(await findButtonTabs(page)).toEqual([]);
      });
    }, 60_000);
    it("does not take filter chips for tabs, and leaves role=tab alone", async () => {
      await withPage(`<div><button onclick="document.querySelector('p').textContent='filtered'">Capacity</button><button onclick="document.querySelector('p').textContent='filtered2'">Quality</button></div>${panes}`, async (page) => {
        expect(await findButtonTabs(page)).toEqual([]);
      });
      await withPage(`<div role=tablist><button role=tab>A</button><button role=tab>B</button></div>${panes}`, async (page) => {
        expect(await findButtonTabs(page)).toEqual([]);
        expect((await page.evaluate(measureInPage)).tabs).toBe(2);
      });
    }, 60_000);
  });
  it("counts a single choice made from a list as one field, once per group, not per option", async () => {
    const one = async (html: string) => {
      let radios = -1;
      await withPage(html, async (page) => { radios = (await page.evaluate(measureInPage)).radios; });
      return radios;
    };
    expect(await one(`<ul><li class=sf-rowlist-pressable>A</li><li class=sf-rowlist-pressable>B</li><li class=sf-rowlist-pressable>C</li></ul>`)).toBe(1);
    expect(await one(`<div role=grid><div role=row aria-selected=false>A</div><div role=row aria-selected=false>B</div></div>`)).toBe(1);
    expect(await one(`<div role=listbox><div role=option>A</div><div role=option>B</div></div>`)).toBe(1);
    expect(await one(`<div><button aria-pressed=true>A</button><button aria-pressed=false>B</button><button aria-pressed=false>C</button></div>`)).toBe(1);
    expect(await one(`<div><div aria-selected=true>Card A</div><div aria-selected=false>Card B</div></div>`)).toBe(1);
    // Not a field: a read-only table, a lone toggle, tabs.
    expect(await one(`<div role=grid><div role=row>A</div><div role=row>B</div></div><button aria-pressed=false>Only</button><div role=tablist><button role=tab aria-selected=true>x</button><button role=tab aria-selected=false>y</button></div>`)).toBe(0);
  }, 60_000);
  it("finds what plain radio inputs and a selectable list of rows show under each choice", async () => {
    await withPage(`<fieldset><label><input type=radio name=r value=a checked> Capacity</label><label><input type=radio name=r value=q onchange="document.getElementById('x').style.display='block'"> Quality</label></fieldset><label id=x style="display:none">Units rejected <input></label>
      <div role=grid><div role=row aria-selected=true onclick="pick(this,'')">One</div><div role=row aria-selected=false onclick="pick(this,'Customs hold kind')">Two</div></div><p id=y></p>
      <script>function pick(r,t){document.querySelectorAll('[role=row]').forEach(e=>e.setAttribute('aria-selected',String(e===r)));document.getElementById('y').textContent=t}</script>`, async (page) => {
      const found = (await revealSweep(page)).join("|");
      expect(found).toContain("Units rejected");
      expect(found).toContain("Customs hold kind");
      expect(await page.locator("input[value=a]").isChecked()).toBe(true);
    });
  }, 60_000);
  it("finds what pressing each row of a pressable list shows", async () => {
    await withPage(`<ul><li class=sf-rowlist-pressable onclick="document.getElementById('y').textContent=''">Capacity</li><li class=sf-rowlist-pressable onclick="document.getElementById('y').textContent='Units rejected'">Quality</li></ul><p id=y></p>`, async (page) => {
      expect((await revealSweep(page)).join("|")).toContain("Units rejected");
    });
  }, 60_000);
  it("moves a form on only by giving a field that checks digits its digits", async () => {
    const html = `<div id=a><label>Customer ID <input id=id></label><p>Digits only.</p><button id=n disabled>Next</button></div><div id=b style="display:none"><p>Review your request</p><button>Confirm request</button></div>
      <script>const i=document.getElementById("id"),n=document.getElementById("n");i.oninput=()=>{n.disabled=!/^\\d+$/.test(i.value)};n.onclick=()=>{a.style.display="none";b.style.display="block"}</script>`;
    await withPage(html, async (page) => {
      const { steps } = await stepThrough(page);
      expect(steps.length).toBeGreaterThanOrEqual(1);
      expect(steps[0]!.text).toContain("Review your request");
      expect(steps[0]!.buttonTexts).toContain("Confirm request");
    });
  }, 60_000);
  it("tries another supplier when the first has no parts, so a dependent select can be filled", async () => {
    const html = `<div id=a><select id=sup onchange="const p=document.getElementById('part');p.innerHTML='<option value=\\'\\'>Choose a part</option>'+({B:'<option>B-1</option>',C:'<option>C-1</option>'}[this.value]||'<option value=\\'\\' disabled>No parts on file</option>')"><option value="">Choose</option><option value=A>A</option><option value=B>B</option><option value=C>C</option></select><select id=part><option value="">Choose a part</option></select><button id=n onclick="if(!document.getElementById('part').value)return;a.style.display='none';b.style.display='block'">Next</button></div><div id=b style="display:none"><p>Review your request</p><button>Submit</button></div>`;
    await withPage(html, async (page) => {
      const { steps } = await stepThrough(page);
      expect(await page.locator("#sup").inputValue()).toBe("B");
      expect(steps[0]?.text).toContain("Review your request");
    });
  }, 60_000);
  it("takes the first choice the eval's data says leads somewhere, and never a disabled option, on any page", async () => {
    const page_ = (order: string[]) => `<select id=sup onchange="document.getElementById('out').textContent=this.value"><option value="">Choose</option>${order.map((n) => `<option value="${n}"${n.startsWith("Empty") ? " disabled" : ""}>${n}${n.startsWith("Empty") ? " (no parts on file)" : ""}</option>`).join("")}</select><p id=out></p>`;
    // The same data, two pages that list the suppliers in different orders: both choose the same supplier.
    for (const order of [["Empty Co", "Albany", "Safran", "Zed"], ["Zed", "Safran", "Empty Co", "Albany"]]) {
      await withPage(page_(order), async (page) => {
        await chooseSelects(page, ["Safran", "Albany"]);
        expect(await page.locator("#sup").inputValue()).toBe("Safran");
      });
    }
    // With no list, the first option that is not disabled (the first option here is, as on a page that disables a supplier with no parts).
    await withPage(page_(["Empty Co", "Albany", "Safran"]), async (page) => {
      await chooseSelects(page);
      expect(await page.locator("#sup").inputValue()).toBe("Albany");
    });
  }, 60_000);
  it("tries another supplier when the first leaves a list of rows empty", async () => {
    const html = `<div id=a><select id=sup onchange="fill(this.value)"><option value="">Choose</option><option value=A>A</option><option value=B>B</option></select><div role=grid id=g><div role=row class=sf-grid-header>Part</div></div><button id=n disabled onclick="a.style.display='none';b.style.display='block'">Next</button></div><div id=b style="display:none"><p>Review your request</p></div>
      <script>function fill(v){const g=document.getElementById('g');g.innerHTML='<div role=row class=sf-grid-header>Part</div>';if(v==='B'){const r=document.createElement('div');r.setAttribute('role','row');r.setAttribute('aria-selected','false');r.innerHTML='<span role=gridcell>P1</span>';r.onclick=()=>{r.setAttribute('aria-selected','true');document.getElementById('n').disabled=false};g.append(r)}}</script>`;
    await withPage(html, async (page) => {
      const { steps } = await stepThrough(page);
      expect(await page.locator("#sup").inputValue()).toBe("B");
      expect(steps[0]?.text).toContain("Review your request");
    });
  }, 60_000);
  it("gives a promised date a date in the future", () => {
    const today = new Date("2028-05-10T12:00:00Z");
    expect(valueFor("date Supplier's new promised date", "", "", "", today) > "2028-05-10").toBe(true);
    expect(valueFor("date Date of the call", "", "", "", today) < "2028-05-10").toBe(true);
  });
  it("does not press a Choose button twice (it would undo the choice) while it tries the other options", async () => {
    const html = `<select id=s><option value="">Pick</option><option>a</option><option>b</option><option>c</option></select><div>Gold <button id=g onclick="this.dataset.on=this.dataset.on==='1'?'0':'1';document.getElementById('n').disabled=this.dataset.on!=='1'">Choose</button></div><button id=n disabled onclick="document.body.append('Review the request')">Review</button>`;
    await withPage(html, async (page) => {
      const { steps } = await stepThrough(page);
      expect(steps[0]?.text).toContain("Review the request");
    });
  }, 60_000);
  it("ticks the box that gates Confirm, and fills the fields a choice has just revealed", async () => {
    const html = `<div id=a><select id=k onchange="document.getElementById('amt').style.display=this.value==='fee'?'block':'none'"><option value="">Choose</option><option value=fee>fee</option><option value=other>other</option><option value=x>x</option></select><label id=amt style="display:none">Fee amount <input type=number id=am></label><button id=n>Next</button></div>
      <div id=b style="display:none"><label><input type=checkbox id=v> I have verified the customer's identity.</label><label><input type=checkbox> Send me offers</label><button id=c disabled>Confirm request</button></div>
      <script>const n=document.getElementById("n");n.onclick=()=>{if(!document.getElementById("am").value)return;a.style.display="none";b.style.display="block"};document.getElementById("v").onchange=e=>{document.getElementById("c").disabled=!e.target.checked}</script>`;
    await withPage(html, async (page) => {
      const { steps } = await stepThrough(page);
      expect(steps.length).toBeGreaterThanOrEqual(1);
      expect(await page.locator("#v").isChecked()).toBe(true);
      expect(await page.locator("#c").isEnabled()).toBe(true);
      expect(await page.locator("input[type=checkbox]").last().isChecked()).toBe(false);
      expect(GATE_TICK.test("Send me offers")).toBe(false);
    expect(GATE_TICK.test("I have contacted the supplier about this delay")).toBe(true);
    });
  }, 60_000);
  it("reads the headers of grid columns that are drawn only once scrolled to", async () => {
    await withPage(`<div role=grid style="width:300px;overflow-x:auto"><div id=w style="width:1200px"><div id=h role=row><span role=columnheader>Customer</span></div></div></div>
      <script>const g=document.querySelector("[role=grid]");g.onscroll=()=>{if(g.scrollLeft>200&&!document.getElementById("late")){const s=document.createElement("span");s.id="late";s.setAttribute("role","columnheader");s.textContent="Arrears share";document.getElementById("h").append(s)}}</script>`, async (page) => {
      expect(await gridHeaders(page)).toEqual(expect.arrayContaining(["Customer", "Arrears share"]));
    });
  }, 60_000);
  it("reads the cells of a column scrolled into view", async () => {
    await withPage(`<div role=grid style="width:300px;overflow-x:auto"><div id=w style="width:1200px"><div role=row><span role=columnheader>Customer</span><span role=gridcell>1001</span></div></div></div>
      <script>const g=document.querySelector("[role=grid]");g.onscroll=()=>{if(g.scrollLeft>200&&!document.getElementById("late")){const s=document.createElement("span");s.id="late";s.setAttribute("role","gridcell");s.textContent="21.3%";document.querySelector("[role=row]").append(s)}}</script>`, async (page) => {
      expect(await gridHeaders(page)).toContain("21.3%");
    });
  }, 60_000);
});
