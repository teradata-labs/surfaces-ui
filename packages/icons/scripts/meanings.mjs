// What each icon means, in a few words, and the other words people look for it by: "name | meaning | other words".
// Written into src/search.ts, apart from the drawings, so an app that imports one icon carries none of it.
const TEXT = `
add | Add or create something | plus new create insert
subtract | Take one away | minus less reduce
remove | Delete for good | trash bin delete rubbish garbage discard
close | Close or dismiss | x cancel dismiss exit clear
confirm | Accept or mark done | check tick yes ok done accept
confirm-all | Accept or mark everything done | check tick double all read
edit | Change something | pencil write modify update
rename | Give a new name | text cursor label title
duplicate | Make a copy | copy clone clipboard
undo | Take back the last change | revert back step reverse
redo | Make the change again | repeat again forward
save | Keep the changes | disk floppy store keep
download | Bring a file to this device | get fetch arrow tray
upload | Send a file from this device | put send arrow tray
export | Send data out to a file | output out csv extract
import | Bring data in from a file | input in load ingest
share | Give others access | send publish nodes
send | Send a message or request | submit paper plane
print | Print on paper | printer paper
link | A link, or copy the link | url chain hyperlink address
open-elsewhere | Open in another tab or app | external new window launch
refresh | Get the latest | reload sync update arrows
reset | Back to how it started | restore default rotate restart
run | Run or play | play start execute go
pause | Hold for now | wait hold break
stop | Stop what is running | end halt square cancel
search | Find something | find magnifier look lookup
filter | Show only some rows | funnel where narrow condition
sort | Change the order | order arrange arrows
sort-ascending | Smallest or A first | order up a-z lowest
sort-descending | Largest or Z first | order down z-a highest
settings | Preferences and options | gear cog preferences options configure
adjust | Change how something is set | sliders tune controls options
more | More actions | ellipsis dots overflow menu kebab
more-below | More actions, standing | ellipsis dots overflow kebab vertical
pin | Keep in place | stick fix tack
attach | Add a file to a message | paperclip attachment clip
archive | Put away without deleting | box store shelve
bookmark | Keep for later | save ribbon
favorite | Mark as liked | star rating favourite
like | Approve or rate well | thumbs up good feedback
dislike | Rate poorly | thumbs down bad feedback
select-all | Choose everything | checkbox check mark
move | Put somewhere else | drag arrows reposition
drag-handle | Hold here to drag | grip dots reorder
generate | Made or suggested by AI | sparkles ai magic suggest create
test | Try it out | flask experiment lab beaker trial
erase | Rub out or clear | eraser clean wipe
menu | Open the menu | hamburger navigation lines
home | The start page | house start main
back | Go back | left arrow previous return
forward | Go forward | right arrow next continue
move-up | Move one place up | arrow raise above
move-down | Move one place down | arrow lower below
previous | The one before | chevron left back
next | The one after | chevron right forward
expand | Show what is inside | chevron down open unfold dropdown caret
collapse | Hide what is inside | chevron up close fold
expand-all | Show everything inside | chevrons open unfold
collapse-all | Hide everything inside | chevrons close fold
first | Go to the first | start beginning chevrons left
last | Go to the last | end chevrons right
go-into | Go one level in | drill down nested reply child
zoom-in | Make it larger | magnify plus enlarge
zoom-out | Make it smaller | magnify minus shrink
fit-to-view | Show all of it | fit scan frame whole
maximize | Use the whole screen | fullscreen full large enlarge
minimize | Back to a smaller size | shrink small exit fullscreen
show-sidebar | Open the side panel | panel open drawer
hide-sidebar | Close the side panel | panel close drawer
left-panel | A panel on the left | sidebar layout dock
right-panel | A panel on the right | sidebar layout dock inspector
bottom-panel | A panel along the bottom | layout dock console
split-view | Two side by side | columns layout compare half
grid-view | Show as a grid of cards | tiles cards layout gallery
list-view | Show as a list | rows lines bullets
dashboard | A page of charts and numbers | overview layout report tiles
wider | Make it wider | horizontal width resize arrows
success | It worked | check circle ok done passed complete
failure | It did not work | cross circle failed x
warning | Take care | alert caution triangle exclamation
error | Something is wrong | alert octagon problem stop
info | More about this | information about details
help | Get help | question support faq
loading | Working on it | spinner busy progress wait
pending | Not started yet | waiting dashed queued todo
blocked | Not allowed | ban forbidden prohibited denied
verified | Checked and trusted | certified badge approved trusted check
notifications | Alerts and news | bell alarm alert
show | Make visible | eye view visible reveal
hide | Make invisible | eye off hidden mask private
lock | Locked or private | secure padlock closed permission
shield | Security | secure protection guard safety
protected | Security in place | shield secure safe guarded check
key | A key or secret | password access credential primary unlock
activity | What has been happening | pulse monitor heartbeat usage
bug | A fault in the software | defect issue problem debug
target | A goal | aim bullseye objective kpi
trend | Going up | increase growth rise up
decline | Going down | decrease fall drop down
power | Turn on or off | on off switch
person | One person | user account profile human
people | Several people | users team group members
add-person | Invite someone | user plus invite new member
remove-person | Take someone off | user minus delete member
sign-in | Enter your account | login log enter door
sign-out | Leave your account | logout log leave exit door
organization | A company or workspace | building office company business
chat | A message or chat | speech bubble conversation talk
comment | A written comment | note message feedback speech
conversations | Several chats | messages threads speech bubbles
agent | An AI assistant | bot robot assistant ai
microphone | Speak or record | mic voice audio record
read-aloud | Read text aloud | speaker volume sound listen voice speech
place | Somewhere on a map | location pin marker address
map | A map | geography location atlas
review | Look over and approve | clipboard audit check approve
tasks | A list of things to do | todo checklist list
file | A file | document page
text-file | A written document | document page doc
code-file | A file of code | script source program
new-file | Make a file | document add create
folder | A folder | directory
open-folder | A folder, opened | directory browse
new-folder | Make a folder | directory add create
image | A picture | photo graphic
note | A short note | sticky memo post-it
book | Something to read | documentation docs guide manual
library | Saved things | shelf books collection
calendar | Dates | date day month
time | A time of day | clock hour when
history | What happened before | past versions recent clock
schedule | When it will run | cron calendar clock plan job
tag | A tag | label category price
label | Text on something | type title text font
bold | Heavy text | strong format
italic | Slanted text | emphasis format
align-left | Line text up on the left | justify format
align-right | Line text up on the right | justify format
theme | Colors and style | palette color colour appearance paint
light | Light mode | sun day bright
dark | Dark mode | moon night
layers | Things stacked on one another | stack levels
package | Something packed to send | box parcel release bundle
plugin | Something plugged in | plug connector integration extension
database | A database | db storage warehouse
add-database | Add a database or source | new source connect db
search-database | Find data in a database | find query lookup db
load-data | Load data into a database | ingest import etl db
table | A table | grid rows columns relation
columns | Several columns | fields attributes
rows | Several rows | records lines
column | One column of a table | field attribute properties
spreadsheet | A sheet of cells | excel sheet grid csv
server | A server | machine host backend
cloud | In the cloud | hosted remote saas
compute | Computing power | cpu processor chip engine
code | Program code | source developer brackets
terminal | A command line | shell console prompt cli
query | A query and its answer | sql select find
formula | A calculation | function fx expression calculate
measure | A number that is summed or averaged | metric sum sigma total aggregate
number | A number | hash integer numeric digit
percent | A share of a hundred | percentage ratio rate
text | Words or letters | string varchar letters
money | An amount of money | currency dollar price cost
branch | A line that splits off | git version fork
merge | Lines that come together | git combine union
compare | Two versions beside each other | diff git difference
workflow | Steps in order | process pipeline flow dag
model | A model | cube box object ml
column-chart | A chart of upright bars | graph histogram vertical
bar-chart | A chart of bars across | graph horizontal
line-chart | A chart of a line over time | graph trend series
area-chart | A chart of a filled line | graph trend series
pie-chart | A chart of shares | graph donut share
scatter-chart | A chart of points | graph correlation plot
stacked-chart | A chart of stacked bars | graph parts
gauge | A value on a dial | meter speed kpi
distribution | How values are spread | bell curve normal histogram
tree | Things inside other things | hierarchy list nested outline
flow | Points joined by lines | graph network path nodes
left-join | Keep every row of the left table | sql join outer venn combine tables
inner-join | Keep only rows that match | sql join venn intersect combine tables
full-join | Keep every row of both tables | sql join outer venn union combine tables
anti-join | Keep rows with no match | sql join except not exists venn exclude tables
dimension | A column to group by | attribute category axis facet
lineage-upstream | What this is built from | source parent inputs origin dependency
lineage-downstream | What is built from this | child outputs impact dependants dependency
pivot | Turn rows into columns | crosstab transpose cross tab swap
incremental-load | Add only what is new | append delta etl cdc new rows
schema-drift | Columns have changed | change schema evolution mismatch
semantic-model | Business meaning over tables | metrics layer definitions semantics
cohort | Groups followed over time | retention triangle
`;

/** Name to `{ meaning, words }`. */
export const MEANINGS = Object.fromEntries(
  TEXT.trim()
    .split("\n")
    .map((line) => {
      const [name, meaning, words] = line.split("|").map((part) => part.trim());
      return [name, { meaning, words }];
    }),
);
