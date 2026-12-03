The "daily commitment" control from onboarding and Settings: a big display-face number, four quick-pick chips (15 / 30 / 45 / 60 min), a 44px-tall slider from 10 to 120 in 5-minute steps, and a live line with the plan it produces.

- The plan line uses the app's own rule: days = 900 ÷ minutes, kept between 10 and 60 (`StudyPilot.planDays(minutes)`), and hours = days × minutes ÷ 60. If the rule changes in `ai-generator.ts`, change it here too.
- Default 30 minutes for new learners; show the plan line in onboarding, hide it (`showPlan={false}`) when the roadmap already exists.
