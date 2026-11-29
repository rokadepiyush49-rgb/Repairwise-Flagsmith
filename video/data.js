window.DATA = {
  "fetchedAt": "2026-11-29T03:18:32.362Z",
  "resultsAsOf": "2026-11-28T12:18:01.478764Z",
  "scenario": {
    "version": 1,
    "locale": "en-US",
    "currency": "USD",
    "title": "Your phone screen just cracked.",
    "story": "You dropped your phone on the pavement this morning. There's a crack right across the screen. Touch still works, but the crack is spreading. You take it to a repair shop down the road and ask for a quote.",
    "disclosure": "This is a role-play for a hackathon A/B test. Your phone isn't broken, nothing gets booked and nothing is charged. We record only the option you pick, under a random ID, using Flagsmith.",
    "shop": "The repair shop down the road",
    "device": "Your 2-year-old smartphone",
    "damage": "Cracked screen, touch still works",
    "repair": {
      "label": "Repair the screen",
      "price": 189,
      "warranty_months": 6,
      "ready": "Today, in about 2 hours"
    },
    "replace": {
      "label": "Buy a new phone",
      "price": 749,
      "warranty_months": 12,
      "ready": "Next-day delivery"
    },
    "impact": {
      "ewaste_avoided_g": 190,
      "co2e_avoided_kg": 45,
      "note": "Illustrative estimates: a typical phone weighs about 190 g, and making a new one emits roughly 45 kg CO₂e."
    },
    "copy": {
      "badge": "Role-play",
      "disclosure_heading": "Before you start",
      "start": "Get a repair quote",
      "quote_heading": "Your quote",
      "compare_rows": {
        "cost": "Cost",
        "warranty": "Warranty",
        "ready": "Ready",
        "ewaste": "E-waste avoided"
      },
      "saves": "Saves",
      "choose_prompt": "What do you do?",
      "choose_repair": "Book the repair",
      "choose_replace": "Buy a new phone instead",
      "not_now": "Not now",
      "thanks_title": "Thanks, your choice is in.",
      "thanks_body": "That's all. Each person sees one of two versions of this quote, and Flagsmith compares how many people choose to repair in each.",
      "later_title": "No problem.",
      "later_body": "Walking away is a real answer too, and we count it. Thanks for taking part.",
      "your_choice": "Your choice",
      "you_saw": "You saw",
      "variant_names": {
        "control": "the repair price only",
        "comparison": "a repair-vs-replace comparison"
      },
      "choice_names": {
        "repair": "Repair the screen",
        "replace": "Buy a new phone",
        "later": "Not now"
      },
      "participant": "Participant ID",
      "share": "Share the role-play",
      "copied": "Link copied",
      "co2e": "CO₂e"
    }
  },
  "flag": {
    "name": "repair_quote",
    "control": "price_only",
    "variant": "comparison",
    "split": [
      50,
      50
    ]
  },
  "experiment": {
    "name": "RepairWise: repair-vs-replace quote",
    "hypothesis": "Showing a repair-vs-replace comparison (cost, warranty, e-waste avoided) instead of the repair price alone will increase the share of people who choose to repair their cracked screen, without increasing the share who abandon the quote.",
    "environment": "Simulation"
  },
  "exposures": {
    "control": 257,
    "comparison": 306
  },
  "srm": 0.038913181418101635,
  "metrics": {
    "repair_chosen": {
      "control": 0.5525291828793775,
      "comparison": 0.6535947712418301,
      "inference": {
        "lift": 0.182914480346129,
        "ci_low": 0.020601438985201975,
        "ci_high": 0.34522752170705606,
        "chance_to_win": 0.9864033103273213
      }
    },
    "quote_abandoned": {
      "control": 0.27626459143968873,
      "comparison": 0.2777777777777778,
      "inference": {
        "lift": 0.005477308294209683,
        "ci_low": -0.26442839751894714,
        "ci_high": 0.2753830141073665,
        "chance_to_win": 0.48413650849014134
      }
    },
    "replace_chosen": {
      "control": 0.17120622568093385,
      "comparison": 0.06862745098039216,
      "inference": {
        "lift": -0.5991532976827094,
        "ci_low": -0.7969834892263821,
        "ci_high": -0.4013231061390367,
        "chance_to_win": 1.460349952076001e-9
      }
    }
  },
  "repo": "github.com/rokadepiyush49-rgb/Repairwise-Flagsmith"
};
