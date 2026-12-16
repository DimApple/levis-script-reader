import { parseFountainOrText } from '../parsers/fountainParser';
import type { ScriptDocument } from '../types/script';

const LATE_CALL_FOUNTAIN = `Title: The Late Call
Author: Levi's Script Studio

INT. HARBOR DISPATCH - NIGHT

Rain streaks down wide bay windows overlooking a dark marina. A single brass desk lamp illuminates tide charts and an open logbook.

LEVI leans over a crackling VHF radio. His jacket is still soaked from the pier.

MAYA steps in from the hallway, shaking out an umbrella, holding two paper cups of black coffee.

MAYA
Tell me that isn't Coast Guard channel sixteen again.

LEVI
It's the ferry captain. He thinks the fog bank rolled past Marker Four ten minutes early.

MAYA
(setting down the coffee)
Of course it did. You checked the barometer before you came back inside?

LEVI
Dropping two millibars an hour. If the southern channel closes before midnight, half the harbor fleet is anchored out past the jetty.

DISPATCHER (V.O.)
Harbor Three, say again your visibility at the north seawall. Over.

LEVI
(keying the mic)
North seawall is under two hundred yards, Dispatch. Tell the tender to hold inside the breakwater until we clear the buoys.

MAYA
You don't have a tender crew on shift after eleven. You're looking at the entire night watch right here.

LEVI (CONT'D)
Then grab the spare slicker off the hook. We're not letting a forty-foot tug drift into the pilings on my watch.

EXT. NORTH SEAWALL - LATER

Sodium dock lamps carve halos through thick coastal mist. Waves slap hard against wet timber.

MAYA holds a heavy lantern steady while LEVI unlatches the signal box on the piling.

MAYA
There—two green flashes past the red buoy! He's already inside the channel!

LEVI
Good. Keep the beam low off the water so you don't blind the wheelhouse.

DISPATCHER (V.O.)
Harbor Three, radar shows the tug slowing to three knots. Nice catch down there.

LEVI
(grinning through the rain)
Copy, Dispatch. Tell the morning crew the coffee pot is already empty.

CUT TO:

INT. HARBOR DISPATCH - DAWN

Pale amber light creeps across the harbor. The radio is silent.

MAYA is asleep in the swivel chair, wrapped in a wool blanket. LEVI quietly sets a fresh mug beside the logbook and clicks off the brass lamp.

> FADE OUT. <
`;

const ROOFTOP_SIDES_FOUNTAIN = `Title: Audition Sides — Rooftop
Author: Studio Rehearsal Sides

EXT. APARTMENT ROOFTOP - DUSK

City lights flicker on beneath a bruised violet-orange dusk. Gravel crunches underfoot.

CLAIRE sits on the concrete parapet with an unmarked manila envelope beside her. The stairwell door creaks open.

LEVI steps onto the roof, scanning the empty tar floor before spotting her.

CLAIRE
You took the stairs.

LEVI
Elevator's out on six again. Plus, if you're leaving town tomorrow, I figured I owed myself four flights to catch my breath.

CLAIRE
(tapping the envelope)
Who said tomorrow? My flight boards at eleven tonight.

LEVI
Tonight. Right. So the voicemail about "sometime next week" was just—what, easing me into it?

CLAIRE
I didn't want to have this conversation across a crowded diner table while somebody dropped silverware behind us.

LEVI
So you picked a windy roof instead.

CLAIRE
At least up here you can actually hear yourself think. Look—inside that envelope is the spare key to the darkroom, plus the contact sheets from October.

LEVI
(stepping closer)
Claire, I'm not asking for the key back. I'm asking why you packed your whole studio without telling anyone on the project.

CLAIRE
Because if I told you on Monday, you would have talked me into staying for one more edit, and then one more screening, until another year vanished.

EXT. ROOFTOP STAIRWELL - MOMENTS LATER

The heavy metal door stands propped open with a brick. Distant traffic hums five stories below.

LEVI holds the envelope lightly between two fingers.

LEVI
Is the train to the airport still from Penn, or are you taking a cab?

CLAIRE
Penn at nine-forty. Why?

LEVI
Because I'm terrible at goodbye speeches, but I still know how to carry a heavy suitcase down four flights of stairs.

CLAIRE
(quietly, smiling)
Come on, then. We've got twenty minutes.
`;

export function createSampleScripts(): ScriptDocument[] {
  const now = Date.now();
  const lateCall = parseFountainOrText(LATE_CALL_FOUNTAIN, {
    id: 'sample-late-call',
    format: 'fountain',
    isSample: true,
  });
  lateCall.importedAt = now;

  const rooftopSides = parseFountainOrText(ROOFTOP_SIDES_FOUNTAIN, {
    id: 'sample-rooftop-sides',
    format: 'fountain',
    isSample: true,
  });
  rooftopSides.importedAt = now - 1000;

  return [lateCall, rooftopSides];
}
