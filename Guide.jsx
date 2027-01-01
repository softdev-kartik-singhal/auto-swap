import React, { useRef, useEffect } from "react";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import { CirclePlay } from "lucide-react";

const step = (element, title, description, extra = {}) => ({
  element,
  popover: { title, description, side: "bottom", align: "center" },
  ...extra,
});

function challenge(d) {
  const picks = d.ranked,
    best = picks[0];
  const question = step(
    ".slots",
    "Which pack would you issue?",
    "Both trip coverage and future demand matter. Try a pack below without changing inventory.",
  );
  question.popover.onPopoverRender = ({ description }, { driver: tour }) => {
    const answers = document.createElement("div");
    answers.className = "answers";
    const feedback = document.createElement("div");
    feedback.setAttribute("aria-live", "polite");
    const buttons = [];
    for (const pack of d.local.filter((x) => !x.reasons.length)) {
      const button = document.createElement("button");
      button.textContent = pack.slot + " · " + pack.id;
      buttons.push(button);
      button.onclick = () => {
        for (const b of buttons)
          b.setAttribute("aria-pressed", String(button === b));
        const scored = picks.find((x) => x.id === pack.id);
        const difference = best.served - scored.served;
        feedback.textContent =
          pack.id === best.id
            ? "Correct! " +
              pack.id +
              " is the top choice. See the recommendation next."
            : difference > 0
              ? "It fits, but the forecast serves " +
                Number(difference.toFixed(2)) +
                " more requests on average with " +
                best.id +
                ". Try again."
              : d.samples
                ? "It fits. The ranking breaks ties by waiting time, then usable energy and pack ID."
                : "It fits. Without a forecast, choose the smallest pack that clears the requirement.";
        tour.refresh();
      };
      answers.append(button);
    }
    description.append(answers, feedback);
  };
  return question;
}
function stepsFor({ role, s, d, dirty }) {
  const steps = [];
  if (role === "Operator" || role === "Driver") {
    const operator = role === "Operator";
    steps.push(
      step(
        ".person",
        "Meet the driver",
        operator
          ? "Check the driver token. Use Scan ID for a QR code, manual entry or a sample scan."
          : "Check that the displayed driver token matches yours. The operator sees this same trip.",
      ),
    );
    if (d && !s.hold && !s.plan) {
      steps.push(
        step(
          ".trip .seg",
          "Check the trip",
          "Confirm distance and vehicle family. Heavy load uses more energy. The station adds a 20% reserve before comparing packs.",
        ),
      );
      if (!dirty && operator && d.ranked.length > 1) steps.push(challenge(d));
    }
    const best = d?.ranked[0];
    const [title, text] = s.travel
      ? [
          "Follow the journey",
          "Use Demo → To arrival to advance to the next stop. Check in there during the reservation window.",
        ]
      : s.done
        ? [
            "Check the receipt",
            "Verify the pack IDs and station. The returned pack goes through inspection.",
          ]
        : s.hold
          ? [
              "Complete the exchange",
              operator
                ? "Use Sample beside each ID for a quick demo. Confirm only after checking the outgoing and returned packs."
                : "Your pack is held until the displayed expiry. The operator confirms the exchange.",
            ]
          : s.plan
            ? [
                "Check in at the station",
                "The next pack is reserved for a specific window. The operator checks it in before scanning.",
              ]
            : dirty
              ? [
                  "Update the decision",
                  "Confirm your changes to get a fresh recommendation.",
                ]
              : best
                ? [
                    "Read the recommendation",
                    best.slot +
                      " holds " +
                      best.id +
                      ". Compare estimated range with the buffered need. " +
                      (operator
                        ? "Hold the pack to start the exchange."
                        : "The operator can place a hold after you confirm."),
                  ]
                : d.options.length
                  ? [
                      "Compare the alternatives",
                      "A wait time is an estimate. Reserve a route to secure packs at future stops, or join the waitlist.",
                    ]
                  : [
                      "Stay at the station",
                      "No route clears every check. Contact the operator or join the waitlist.",
                    ];
    steps.push(step(".result", title, text));
    if (operator)
      steps.push(
        step(
          ".cabinet h2",
          "Inspect any slot",
          "Select a slot after the tour for charge, health, clearance and event history. A fault or stale reading blocks release.",
        ),
      );
    if (!dirty && d && !s.hold && !s.plan)
      steps.push(
        step(
          "main details summary",
          "See the calculation",
          "Open this row to check the energy formula, alternatives and exact reasons for exclusions.",
          { disableActiveInteraction: false, advanceOn: "click" },
        ),
      );
  } else if (role === "Operations") {
    steps.push(
      step(
        ".road",
        "Trace the network",
        "The invented Gwalior roads show distance and travel time. Expand a station below to inspect compatible stock.",
      ),
      step(
        ".transfer h2",
        "Review transfers",
        "Approval moves the proposed pack into transit. It becomes available only when it arrives.",
      ),
      step(
        ".audit h2",
        "Check the audit trail",
        "Use the simulated timestamps to review holds, faults and arrivals.",
      ),
    );
  } else {
    steps.push(
      step(
        ".replay-source",
        "Choose a decision",
        "Compare a live choice or load a saved decision. Replay leaves the station unchanged.",
      ),
      step(
        ".step-replay",
        "Advance both branches",
        "Press Step to send the same events to both timelines, or use Next to skip.",
        { disableActiveInteraction: false, advanceOn: "click" },
      ),
      step(
        ".timelines",
        "Compare the remaining packs",
        "Look for differences in ready stock, waiting and service after the same arrival.",
      ),
      step(
        ".controls",
        "Run a fair comparison",
        "Adjust demand and fleet size, then run 30 paired seeds. Export JSON to keep the inputs and outcomes.",
      ),
    );
  }
  steps.push(
    step(
      ".roles",
      "Switch perspectives",
      "Driver shares the trip. Operations manages stock. Replay compares decisions without changing inventory.",
    ),
  );
  if (s.demo)
    steps.push(
      step(
        ".demo",
        "Present at your pace",
        "Open Demo to change the clock or reset a scenario. Try D17 for a swap, V2 for demand, C150 for routing and W1 for waiting.",
      ),
    );
  return steps.filter((x) => document.querySelector(x.element));
}
export default function Guide(props) {
  const active = useRef(null);
  useEffect(
    () => () => active.current?.destroy(),
    [
      props.role,
      props.s.name,
      props.s.hold?.id,
      props.s.done,
      props.s.station,
      props.d?.ranked.map((p) => p.id).join(","),
      props.dirty,
    ],
  );
  function start() {
    const y = window.scrollY;
    const tour = driver({
      steps: stepsFor(props),
      popoverClass: "sense-tour",
      showProgress: true,
      progressText: "{{current}} of {{total}}",
      prevBtnText: "Back",
      nextBtnText: "Next",
      doneBtnText: "Finish",
      stageRadius: 14,
      stagePadding: 6,
      overlayColor: "#081927",
      overlayOpacity: 0.68,
      disableActiveInteraction: true,
      animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      scrollIntoView: { block: "center" },
      onDestroyed: () => {
        active.current = null;
        window.scrollTo(0, y);
      },
    });
    active.current = tour;
    tour.drive();
  }
  return (
    <button className="guide" onClick={start} aria-label="Start guide">
      <CirclePlay />
      Guide
    </button>
  );
}
