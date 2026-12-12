from app.models.phrase import QuickPhrase

# Seeded with the same values as src/mocks/phrases.json.
# School deployment: common answers (general) and school-office replies.
PHRASES: list[QuickPhrase] = [
    QuickPhrase(id="p1", category="general", text="Yes"),
    QuickPhrase(id="p2", category="general", text="No"),
    QuickPhrase(id="p3", category="general", text="Thank you"),
    QuickPhrase(id="p4", category="general", text="Please wait a moment"),
    QuickPhrase(id="p5", category="general", text="I understand"),
    QuickPhrase(id="p6", category="general", text="I don't understand"),
    QuickPhrase(id="p7", category="general", text="Can you repeat that"),
    QuickPhrase(id="p8", category="general", text="Sorry"),
    QuickPhrase(id="p9", category="school", text="Good morning, how can I help you?"),
    QuickPhrase(id="p10", category="school", text="What is your name?"),
    QuickPhrase(id="p11", category="school", text="Are you a student?"),
    QuickPhrase(id="p12", category="school", text="Which teacher do you need?"),
    QuickPhrase(id="p13", category="school", text="Please wait here"),
    QuickPhrase(id="p14", category="school", text="The room is on the left"),
    QuickPhrase(id="p15", category="school", text="The room is on the right"),
    QuickPhrase(id="p16", category="school", text="Please come back tomorrow"),
]
