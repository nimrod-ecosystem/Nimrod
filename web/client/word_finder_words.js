// word_finder_words.js — EVERYDAY WORDS AND WHAT PEOPLE REMEMBER ABOUT THEM, for "What's That Word?" (word_finder.js). Data, no DOM.
//
// WHY A LIST, WHEN THE SITE HAS A DICTIONARY (meanings/). A dictionary says what a thing IS; somebody hunting for a word says what
// it is FOR. Its umbrella is "a lightweight handheld collapsible canopy", with no rain in it. Tried on 57 plain descriptions, the
// dictionary alone had the word among its first six for about four in ten. So the words of a house, a kitchen, a street and a day are described here the way people describe them, and
// the dictionary is searched as well for everything else.
//
// WRITTEN FOR THIS SITE, in plain words. One line each:   word: the meaning that is shown | more things somebody might say
// To add one, add a line to the group it belongs in. The groups are also how the words are browsed with no typing at all.

const GROUPS_TEXT = {
  kitchen: ['In the kitchen', `
apron: What you wear over your clothes to keep them clean while you cook. | tie cover cooking
blender: A machine that whirls food into a drink or a soup. | smoothie mix spin milkshake
bowl: A round, deep dish for soup or cereal. | eat from mixing
can opener: The tool that cuts the lid off a can. | tin open lid cans soup tuna
colander: A bowl full of holes, for draining pasta or washing vegetables. | strainer sieve water noodles rinse
corkscrew: The twisted tool that pulls the cork out of a wine bottle. | open wine
cup: A small thing with a handle, for drinking tea or coffee. | drink mug
cutting board: The flat board you chop food on. | knife chop slice
dishwasher: The machine that washes the plates and cups. | dishes clean
fork: The thing with points that you pick up food with. | eat prongs tines stab silverware
freezer: The very cold box that keeps food frozen. | ice cream cold
frying pan: A flat pan for cooking eggs or bacon. | skillet fry stove
glass: What you drink water from. You can see through it. | cup drinking clear
grater: The rough tool you rub cheese on to shred it. | shred cheese
kettle: What you boil water in for tea. | whistles hot water pot
knife: The sharp thing you cut food with. | slice blade sharp
ladle: The big deep spoon for serving soup. | scoop soup pour
lid: The top that covers a pot or a jar. | cover close
measuring cup: The cup with lines on it that tells you how much. | flour amount bake recipe
microwave: The box that heats food in a minute or two. | warm leftovers popcorn fast oven beeps
mug: A big, heavy cup with a handle, for coffee or cocoa. | drink hot
napkin: The paper or cloth you wipe your mouth with. | wipe hands dinner table
oven: The hot box you bake in. | bake cake roast cook
oven mitt: The thick glove that keeps your hand from burning. | hot pan potholder
peeler: The tool that takes the skin off a potato or a carrot. | skin peel vegetable
pitcher: A jug for pouring water or lemonade. | pour jug drinks
plate: The flat dish you eat dinner from. | food round dish
recipe: The instructions for cooking something. | directions ingredients how to make cook
refrigerator: The big cold box that keeps food fresh. | fridge cold milk
rolling pin: The round stick that makes dough flat. | pie dough bake roll
saucepan: A small deep pot with a handle, for the stove. | boil cook
sink: Where you wash the dishes and your hands. | faucet water drain basin
spatula: The flat tool that flips pancakes or scrapes a bowl. | flip turn egg
spoon: What you eat soup with and stir with. | stir silverware
stove: What you cook on, with burners on top. | burner hot pot pan range
toaster: What makes bread brown and crisp, and pops it up. | toast bread pops
tongs: The tool that grabs hot food, like a big pair of pincers. | grab salad grill squeeze
tray: The flat thing you carry food and drinks on. | carry serve
whisk: The wire tool for beating eggs or cream. | beat stir whip
`],
  food: ['Food and drink', `
apple: A round, crunchy fruit, red or green. | tree pie core
avocado: A soft green fruit with a big pit, mashed into guacamole. | toast green
bacon: Salty strips of pork, fried for breakfast. | pig crispy meat eggs
bagel: A round, chewy bread with a hole in the middle. | cream cheese
banana: A long yellow fruit that monkeys like. You peel it. | peel bunch
biscuit: A small, soft, flaky bread, good with butter or gravy. | breakfast roll
bread: What sandwiches are made with. It comes in a loaf. | slice loaf toast baker
broccoli: A green vegetable that looks like a little tree. | tree
butter: The yellow spread you put on toast. | cream spread
cake: The sweet thing with frosting and candles, for a birthday. | birthday dessert frosting
carrot: The long orange vegetable that rabbits like. | bunny root crunchy
celery: Long, crunchy, stringy green stalks. | stalk peanut butter crunchy
cereal: What you pour milk on for breakfast. | bowl flakes breakfast
cheese: What is made from milk and goes on pizza and burgers. | yellow mouse slice
cinnamon: The brown spice on toast, apple pie and rolls. | spice sweet brown stick
coffee: The hot brown drink that wakes people up. | morning caffeine beans
cookie: A small, flat, sweet thing, often with chocolate chips. | biscuit bake jar snack
corn: Yellow kernels that grow on a cob. | cob farm popcorn
cucumber: The long, cool, green vegetable that pickles are made from. | pickle salad
egg: What a chicken lays. You fry it or scramble it. | hen shell yolk
garlic: The strong-smelling bulb used in Italian food. | clove vampire smell breath
grape: A small, round fruit that grows in bunches and becomes wine. | wine raisin bunch
gravy: The brown sauce for mashed potatoes. | sauce turkey pour
hamburger: A round piece of beef in a bun. | burger bun ketchup
honey: The sweet, sticky stuff that bees make. | bee syrup
ice cream: The frozen sweet in a cone. | cone scoop cold dessert
jam: The sweet fruit spread for toast. | jelly strawberry spread
ketchup: The red sauce for french fries. | tomato sauce red
lemon: The sour yellow fruit. | sour lemonade
lettuce: The green leaves in a salad. | leaf salad
milk: The white drink that comes from a cow. | cow cereal
mushroom: The little thing with a cap and a stem that grows in damp places. | fungus toadstool pizza
mustard: The yellow sauce for hot dogs. | sauce
oatmeal: The hot, mushy cereal made from oats. | porridge breakfast
onion: The round vegetable with layers that makes you cry when you cut it. | cry eyes tears layers
orange: A round, juicy fruit with the same name as its color. | juice peel citrus
pancake: The flat, round breakfast you put syrup on. | syrup griddle flat
peach: The fuzzy, juicy fruit with a big pit. | fuzz pit stone
peanut butter: The thick brown spread that goes with jelly. | nut spread sandwich sticky
pepper: The black stuff you shake on food beside the salt. | sneeze shaker spice
pickle: A sour, crunchy cucumber from a jar. | sour jar brine
pie: The round dessert with a crust and fruit inside. | crust slice pumpkin
pineapple: The big, spiky, sweet yellow fruit with leaves on top. | spiky tropical hawaii
pizza: The flat, round food with tomato sauce and cheese, cut in slices. | italian pepperoni delivery
popcorn: The snack you eat at the movies. | movie pop kernels
potato: The brown vegetable from the ground that becomes french fries. | mashed fries chips
pumpkin: The big orange thing you carve for Halloween. | halloween carve jack-o-lantern
raisin: A dried grape. | dried wrinkled
rice: Small white grains, eaten with a lot of Asian food. | grain
salad: A cold bowl of lettuce and vegetables. | lettuce dressing greens
salt: The white grains that make food taste better, and the sea. | shaker sea chips
sandwich: Two slices of bread with something in between. | lunch bread
sausage: Ground meat in a long, thin tube. | link hot dog
soup: The hot food you eat with a spoon when it is cold out. | broth bowl sick
spaghetti: Long, thin noodles with tomato sauce. | pasta noodle meatball
strawberry: The small, red, sweet fruit with seeds on the outside. | berry shortcake
sugar: The sweet white stuff you put in coffee. | sweet
syrup: The thick, sweet stuff you pour on pancakes. | maple sticky
tea: The hot drink made from leaves in a little bag. | bag leaf hot
tomato: The round, red, juicy thing in salads and sauce. | red vine sauce
turkey: The big bird people eat at Thanksgiving. | thanksgiving gobble
vinegar: The sour liquid on salads and in pickles. | sour salad
waffle: The breakfast with little squares that hold the syrup. | syrup squares iron
watermelon: The huge green fruit that is red inside, with black seeds. | summer seeds rind
yogurt: The thick, sour, creamy food made from milk. | cup fruit
`],
  house: ['Around the house', `
armchair: A big, soft chair with places for your arms. | recliner sit comfortable
attic: The room under the roof where old things are kept. | upstairs top storage
basement: The rooms under the house. | cellar downstairs underground
bathtub: What you lie down in to wash. | bath soak bathroom water
blanket: The warm cover on a bed. | cover warm bed
broom: The stick with bristles that you sweep the floor with. | sweep dust witch
bucket: A round thing with a handle, for carrying water. | pail mop
candle: The wax stick you light. | wax flame wick birthday
carpet: The soft covering all over a floor. | rug vacuum
ceiling: The top of a room, over your head. | above roof
chandelier: The fancy light with many bulbs that hangs from above. | crystal hanging lamp dining
chimney: Where the smoke goes out of the roof. | smoke santa brick
clock: What tells you the time, on the wall. | hands tick alarm
closet: The little room where your clothes hang. | clothes hang
couch: The long, soft seat for two or three people. | sofa living room sit
curtain: The cloth that hangs over a window. | window drapes shower
cushion: The soft thing you sit on or lean on. | couch pillow
doorbell: The button by the front door that rings. | ring door button
doorknob: The round thing you turn to open a door. | handle turn
drawer: The box that slides out of a desk or a dresser. | slide pull socks
dresser: The furniture with drawers for your clothes. | bureau drawers bedroom
dryer: The hot machine that spins the wet laundry. | laundry clothes tumble lint
dustpan: What you sweep the dirt into. | sweep broom
extension cord: The long wire that lets a plug reach further. | plug electric outlet
fan: The thing with blades that spins and blows air. | cool blow blades breeze
faucet: What the water comes out of. | tap sink water
fireplace: Where you burn logs in the living room. | fire logs mantel
flashlight: The light you carry in your hand when the power is out. | torch battery dark
furniture: Tables, chairs, beds and couches, all together. | house
garage: Where the car is kept. | car park
hanger: What you hang a shirt on in the closet. | hook coat closet
iron: The hot thing that takes wrinkles out of clothes. | wrinkle press flat steam
ironing board: The long, thin table you press clothes on. | wrinkle press
key: The small metal thing that opens a lock. | lock door ring
lamp: A light that stands on a table. | light shade bulb
laundry: The dirty clothes that need washing. | wash clothes basket
light bulb: The glass thing you screw into a lamp. | screw lamp
light switch: What you flip on the wall to see in the dark. | on off flip
lock: What keeps a door shut until you use a key. | key door safe
mailbox: Where the letters are put. | letter mail post
mattress: The thick, soft part of a bed that you lie on. | bed springs sleep
mirror: The glass you see yourself in. | reflection face look
mop: The stick with a wet end for washing the floor. | floor wash bucket
nightstand: The little table beside a bed. | bedside table
outlet: The holes in the wall where you plug things in. | plug electric socket
pillow: The soft thing you put your head on in bed. | head sleep feathers
plunger: The rubber cup on a stick that unclogs a toilet. | clog toilet drain
quilt: The bed cover sewn from many pieces of cloth. | patchwork blanket sew
remote: What you point at the television to change the channel. | control tv clicker channel buttons
rocking chair: The chair that goes back and forth. | rock porch grandma
rug: The piece of carpet in the middle of a floor. | mat carpet
shampoo: The soap for your hair. | hair wash shower
sheet: The thin cloth on a bed. | bed
shelf: The flat board on the wall that holds books. | books wall
shower: Where you stand under water to get clean. | bathroom wash water
smoke alarm: The thing on the ceiling that beeps when something burns. | detector fire beep battery
soap: What you rub on your hands to get them clean. | wash bubbles bar
stairs: The steps from one floor to the next. | steps climb up
stool: A seat with no back. | sit bar
television: The screen you watch shows on. | tv watch
thermostat: The thing on the wall that sets how warm the house is. | temperature heat degrees
toilet: The seat in the bathroom that you flush. | flush bathroom
toothbrush: What you clean your teeth with. | teeth brush
toothpaste: The minty stuff you squeeze out to clean your teeth. | tube mint teeth
towel: What you dry yourself with. | dry bath beach
trash can: Where you throw things away. | garbage waste basket bin
vacuum cleaner: The loud machine that sucks up dirt from the carpet. | suck carpet hoover
vase: What you put cut flowers in. | flowers
wallpaper: The paper with a pattern that is pasted on a wall. | paste pattern
washing machine: The machine that washes your clothes. | laundry washer spin
window: The glass in the wall that you look out of. | glass outside open
`],
  clothes: ['Clothes and things you wear', `
backpack: The bag you wear on your back for school. | school bag straps
belt: What goes around your waist to hold your pants up. | buckle waist pants leather
boots: Tall shoes for snow or mud. | shoes rain cowboy
bow tie: The tie shaped like a butterfly. | tuxedo neck
bracelet: Jewelry for your wrist. | wrist jewelry charm
button: The small, round thing that closes a shirt. | shirt hole sew round
cane: The stick you lean on when you walk. | walking stick
coat: What you wear outside when it is cold. | winter jacket warm
collar: The part of a shirt that goes around your neck. | neck shirt
earring: Jewelry for your ears. | ear jewelry pierced
glasses: What you wear to see better. | eyes read see lenses spectacles
gloves: What keeps your fingers warm. | hands winter fingers
hat: What you wear on your head. | head cap
jeans: Blue pants made of tough cloth. | denim blue pants
mittens: Gloves with one part for all your fingers. | hands winter snow
necklace: Jewelry for your neck. | neck jewelry beads pearls
necktie: What is knotted around the neck of a dress shirt. | tie suit knot
pajamas: What you wear to bed. | sleep night bedtime
pocket: The part of your pants you keep your keys in. | hands pants
purse: The bag a lady keeps her wallet and keys in. | handbag bag
ring: The jewelry you wear on a finger when you are married. | finger wedding diamond
robe: The long, loose thing you put on after a bath. | bathrobe morning
sandals: Open shoes for summer. | summer toes beach shoes
scarf: The long cloth you wrap around your neck. | neck winter wrap knit
shoelace: The string that ties a shoe. | tie shoe knot
slippers: Soft shoes for inside the house. | feet house soft
sneakers: Shoes for running and playing. | running gym shoes tennis
snowshoe: What you strap on your feet to walk on top of deep snow. | winter walk
socks: What you wear on your feet inside your shoes. | feet pair
sunglasses: Dark glasses for a bright day. | sun shades eyes
sweater: The warm knitted top. | knit wool warm
swimsuit: What you wear in the pool. | bathing suit pool beach
tuxedo: The black suit a groom wears. | wedding formal suit
umbrella: What you hold over your head to keep the rain off. | rain dry wet open
wallet: The small, folded thing you keep money and cards in. | money cards pocket
watch: The little clock you wear on your wrist. | tell time wrist hands
zipper: The thing with teeth that you pull up to close a jacket. | teeth jacket pull pants
`],
  tools: ['Tools and fixing things', `
anvil: The heavy iron block a blacksmith hammers on. | blacksmith heavy
axe: The tool for chopping wood. | chop tree wood
battery: What you put in a toy or a flashlight to make it go. | power charge
bolt: The thick metal pin that a nut screws onto. | nut screw
bubble level: The tool with a bubble that shows if a shelf is straight. | flat straight carpenter
chisel: The sharp tool you tap with a hammer to carve wood or stone. | carve wood
clamp: The tool that holds two things tight together. | hold glue squeeze
crowbar: The metal bar you pry things open with. | pry bar open
drill: The tool that makes holes. | hole spin bit dentist
glue: The sticky stuff that holds things together. | stick paste
hammer: What you hit a nail with. | nail bang pound
hinge: What lets a door swing open. | door swing squeak
hook: The bent piece of metal you hang things on. | hang fish pirate
ladder: What you climb to reach something high. | climb rungs roof steps
magnet: What sticks to metal and to the refrigerator. | metal fridge pull
nail: The small, sharp, metal thing you hit with a hammer. | hammer wood
nut: The small metal ring that screws onto a bolt. | bolt
paintbrush: What you put paint on with. | paint bristles
pliers: The tool that grips and bends wire. | grip pinch squeeze wire
pulley: The wheel and rope for lifting heavy things. | rope lift wheel
rope: The thick, strong string for tying and pulling. | tie knot
ruler: The straight stick with inches on it. | measure inches line
sandpaper: The rough paper that makes wood smooth. | smooth rough wood
saw: The tool with teeth that cuts wood. | cut wood teeth
screw: The metal thing with a twist, that you turn into wood. | twist screwdriver
screwdriver: The tool that turns screws. | turn screw
tape: The sticky strip that comes on a roll. | sticky roll wrap scotch duct
tape measure: The long metal ribbon that pulls out to show how long something is. | inches length
toolbox: What you carry a hammer and wrenches in. | carry tools
wheelbarrow: The cart with one wheel that you push around the garden. | cart push dirt garden
wire: Thin metal thread that electricity goes through. | electric metal
wrench: The tool that turns a nut or a bolt. | bolt nut turn plumber
`],
  desk: ['At a desk', `
binder: The hard folder with rings that holds paper. | rings paper school
bookmark: What keeps your place in a book. | page place read
calculator: The little machine that does sums. | math add numbers
calendar: What shows the days and months. | date month days year wall
computer: The machine you write and look things up on. | screen keyboard internet
crayon: The wax stick that children color with. | color wax child
dictionary: The book that tells you what words mean. | words meaning spell
envelope: What you put a letter in. | letter mail lick stamp
eraser: What rubs out a pencil mistake. | rubber pencil mistake
folder: What you keep papers together in. | paper file
highlighter: The bright yellow marker for the important words. | yellow marker
keyboard: What you type on. | type letters keys
magnifying glass: The round lens that makes small things look big. | bigger detective lens
newspaper: The paper with the news, that comes in the morning. | news read
notebook: The book of blank pages you write in. | paper write lined
paper clip: The bent wire that holds pages together. | papers hold
password: The secret word that lets you into a computer. | secret login
pen: What you write with, in ink. | ink write
pencil: What you write with, that can be rubbed out. | write lead sharpen
printer: The machine that puts pages from a computer on paper. | print ink
scissors: What you cut paper with. | cut blades
signature: Your name, the way you write it. | name sign
stamp: The little sticker you put on a letter to mail it. | envelope corner lick post postage
stapler: The thing you press to fasten papers together with a bit of wire. | staple paper
thumbtack: The little pin you push into a bulletin board. | pin board push
`],
  animals: ['Animals', `
alligator: The big, green animal with a long mouth full of teeth, in a swamp. | crocodile swamp florida
ant: The tiny insect that comes to a picnic and lives in a hill. | insect picnic hill
bat: The animal that flies at night and hangs upside down. | cave vampire night
bear: The big, furry animal that sleeps all winter. | grizzly teddy honey woods hibernate
beaver: The animal with a flat tail that builds dams. | dam wood tail teeth
bee: The yellow and black insect that makes honey and stings. | sting honey buzz
butterfly: The insect with big, pretty wings, that was a caterpillar. | wings caterpillar
camel: The animal with humps that crosses the desert. | hump desert
caterpillar: The fuzzy crawling thing that turns into a butterfly. | crawl cocoon
chicken: The bird on a farm that lays eggs. | hen egg farm rooster
chipmunk: The tiny striped animal that stuffs its cheeks with nuts. | squirrel stripes
cow: The farm animal that gives milk and says moo. | milk moo farm
crab: The sea animal with claws that walks sideways. | claws beach sideways shell
crow: The big, black bird that says caw. | caw black
deer: The brown animal in the woods with antlers. | antlers woods bambi
dolphin: The smart, friendly, gray animal that jumps out of the sea. | sea smart jump
dragonfly: The long, thin insect with four clear wings, by a pond. | insect pond
duck: The bird that swims on a pond and says quack. | quack pond bread
eagle: The big bird that is on the American seal. | bald bird america
elephant: The huge, gray animal with a trunk. | trunk big ears tusks
flamingo: The pink bird that stands on one leg. | pink leg
fox: The red animal like a small dog with a bushy tail. | red sly tail
frog: The green animal that hops and says ribbit. | hop pond croak toad
giraffe: The very tall animal with a long neck and spots. | neck tall spots
goat: The farm animal with horns and a beard that eats anything. | horns beard kid
goldfish: The little orange fish in a bowl. | bowl fish pet
hamster: The small, furry pet that runs in a wheel. | wheel cage pet
hedgehog: The small animal covered in spikes that rolls into a ball. | spikes ball prickly
hippopotamus: The huge, round animal that lies in rivers in Africa. | river africa
horse: The animal people ride. | ride saddle gallop pony
hummingbird: The tiny bird that hovers at flowers. | tiny bird wings nectar
jellyfish: The soft, clear sea animal that stings. | sting sea
kangaroo: The animal that hops and carries its baby in a pouch. | australia pouch hop
kitten: A baby cat. | small young pet
ladybug: The small, round, red insect with black dots. | spots red insect
lion: The big cat with a mane, king of the jungle. | mane roar king
lobster: The red sea animal with big claws, eaten with butter. | claws sea
lizard: The small animal like a tiny dinosaur, that can lose its tail. | tail gecko
monkey: The animal that swings in trees and likes bananas. | swing tree tail
moose: The huge animal with wide, flat antlers. | antlers canada
mosquito: The insect that bites and makes you itch. | bite itch blood
mouse: The tiny animal with a long tail that likes cheese. | cheese small tail
octopus: The sea animal with eight arms. | eight arms tentacles
ostrich: The biggest bird. It runs fast and cannot fly. | run bird big
otter: The playful brown animal that floats on its back. | river swim play
owl: The bird that says hoo at night. | hoot night wise
panda: The black and white bear that eats bamboo. | bamboo china
parrot: The bright bird that can talk. | talk pirate polly
peacock: The blue bird with the huge, fancy tail. | tail feathers
penguin: The black and white bird that swims and lives on the ice, and cannot fly. | antarctica tuxedo waddle cold
pig: The pink farm animal that rolls in mud. | mud oink bacon
porcupine: The animal covered in long quills. | quills spikes
puppy: A baby dog. | young pet
rabbit: The animal with long ears that hops. | bunny hop carrot ears
raccoon: The animal with a black mask that gets into the trash. | mask garbage night
rhinoceros: The big gray animal with a horn on its nose. | horn africa
rooster: The bird that crows in the morning. | morning farm crow cock
seagull: The white bird at the beach that steals your fries. | beach gull bird
seahorse: The tiny sea animal with a head like a horse. | sea
shark: The big fish with lots of teeth. | teeth fin sea jaws
sheep: The farm animal that wool comes from. | wool lamb baa
skunk: The black and white animal that smells terrible. | smell stripe spray
snail: The slow little animal with a shell on its back. | slow shell slime
snake: The long animal with no legs that hisses. | hiss slither poison
spider: The bug with eight legs that spins a web. | web eight legs
squirrel: The animal with a bushy tail that buries nuts. | nuts acorn tree tail
starfish: The sea animal with five arms. | beach five
swan: The big, white bird with a long, curved neck. | white pond lake
tiger: The big orange cat with black stripes. | stripes cat
turtle: The slow animal with a hard shell. | shell slow tortoise
walrus: The big sea animal with two long tusks. | tusks ice
whale: The biggest animal in the sea. | blubber spout ocean
wolf: The wild animal like a dog that howls at the moon. | howl pack
woodpecker: The bird that knocks holes in trees. | peck knock tree
zebra: The animal like a horse with black and white stripes. | stripes africa
`],
  people: ['People and their jobs', `
accountant: The person who does your taxes and adds up the money. | taxes money numbers
actor: Someone who plays a part in a movie or a play. | movie stage act star
architect: The person who designs buildings. | design buildings plans draw
artist: Someone who paints or draws. | paint draw
astronaut: Someone who goes into space. | space rocket moon
astronomer: Someone who studies the stars. | stars telescope planets
author: The person who wrote a book. | write book writer
baker: The person who makes bread and cakes. | bread bake
barber: The man who cuts men's hair. | haircut shave
bride: The woman getting married, in the white dress. | wedding white dress
butcher: The person who cuts and sells meat. | meat
carpenter: Someone who builds things out of wood. | wood build
cashier: The person who takes your money at a store. | store checkout register pay
chef: The person who cooks in a restaurant. | cook restaurant
clown: The funny person with a red nose at the circus. | circus funny nose
coach: The person who trains a team. | team sports
conductor: The person who waves a stick in front of an orchestra, or takes tickets on a train. | orchestra train baton
cousin: Your aunt or uncle's child. | family aunt uncle
dentist: The doctor for your teeth. | teeth tooth cavity drill
detective: Someone who works out who did a crime. | crime clues solve mystery
electrician: The person who fixes lights and wiring. | wires electric fix
engineer: Someone who works out how to build machines or bridges, or drives a train. | machines bridges train
farmer: Someone who grows food and keeps animals. | farm crops tractor
firefighter: The person who puts out fires. | fire hose truck fireman
florist: The person who sells flowers. | flowers bouquet shop
grandmother: Your mother's or father's mother. | grandma nana
groom: The man getting married. | wedding husband
hairdresser: The person who cuts and styles hair. | hair cut salon beautician
janitor: The person who cleans a school or an office. | clean mop custodian
judge: The person in the black robe who decides in court. | court robe gavel law
landlord: The person you pay rent to. | rent apartment owner
lawyer: The person who speaks for you in court. | court attorney law sue
librarian: The person who helps you find books. | books library quiet
lifeguard: The person who watches the swimmers. | pool beach swim whistle
magician: Someone who does tricks and pulls rabbits out of hats. | magic tricks rabbit hat
mail carrier: The person who brings the letters. | mailman postman letters
mechanic: The person who fixes cars. | car engine garage repair
nephew: Your brother's or sister's son. | family
niece: Your brother's or sister's daughter. | family
neighbor: The person who lives next door. | next door street
nurse: The person who takes care of you beside the doctor. | hospital doctor care
optician: The person who fits your glasses. | glasses eyes
painter: Someone who paints walls or pictures. | paint walls
passenger: Someone who rides but does not drive. | ride car bus
pharmacist: The person behind the counter where you pick up pills. | drugstore pills prescription
photographer: Someone who takes pictures. | camera pictures
pilot: The person who flies a plane. | airplane fly cockpit
plumber: The person who fixes pipes and leaks. | pipes sink leak toilet water
police officer: The person with a badge who catches robbers. | cop badge arrest
principal: The person in charge of a school. | school boss
referee: The person with a whistle and a striped shirt at a game. | whistle game rules umpire
sailor: Someone who works on a ship. | ship navy sea
sculptor: Someone who carves statues. | statue carve stone
seamstress: A woman who sews clothes. | sew dress
secretary: The person who answers the phone and types in an office. | office phone type
tailor: The person who makes suits fit. | suit sew
teacher: The person who helps you learn at school. | school class
veterinarian: The doctor for animals. | vet pets dog cat sick
volunteer: Someone who helps without being paid. | help free
waiter: The person who brings your food in a restaurant. | restaurant server menu tip waitress
`],
  places: ['Places', `
airport: Where the planes take off. | fly planes luggage
aquarium: The place to see fish and sharks behind glass. | fish tank
bakery: The shop that sells bread and cakes. | bread shop
bank: Where you keep your money. | money account
beach: The sand beside the sea. | sand ocean waves
bridge: What a road crosses a river on. | river cross over
campground: Where you sleep in a tent. | camping tent
castle: The big stone house of a king, with towers. | king knight moat
cemetery: Where people are buried. | graves graveyard buried
church: Where people go to pray on Sunday. | pray sunday steeple
circus: The show in a tent with clowns and acrobats. | tent clown
courthouse: The building where trials are held. | judge trial
elevator: The little room that takes you up and down in a building. | floors up down lift
escalator: The stairs that move. | moving stairs mall
factory: Where things are made by machines. | machines make plant
farm: Where crops and cows are. | cows barn country
fountain: Where water shoots up in a park. | water coins
grocery store: Where you buy food. | supermarket shopping food
gym: Where you go to exercise. | exercise weights
harbor: Where the boats are tied up. | boats port dock
hospital: Where you go when you are very sick. | doctors sick
hotel: Where you stay when you travel. | travel room vacation motel
island: Land with water all around it. | water land
kindergarten: The first year of school. | school five
library: The place you borrow books from. | read borrow quiet building
lighthouse: The tower with a light that warns ships. | ships light tower
mall: The big building full of stores. | shopping stores
museum: Where old things and paintings are shown. | art dinosaur paintings
park: The green place in a town with trees and benches. | grass trees bench
parking lot: Where you leave the car at a store. | cars park
playground: Where there are swings and a slide. | swings slide children
post office: Where you mail a package. | mail stamps
restaurant: Where you pay to eat dinner. | eat menu
skyscraper: A very, very tall building. | tall building city
stadium: The huge place where they play football. | football game seats
theater: Where you go to see a movie or a play. | movie play stage
tunnel: The road that goes through a mountain. | mountain dark train
windmill: The building with big blades that turn in the wind. | blades holland
zoo: Where you go to see lions and monkeys. | animals cages
`],
  going: ['Getting around', `
airplane: The thing with wings that you fly in. | fly wings plane
ambulance: The truck with a siren that takes you to the hospital. | siren hospital emergency
anchor: The heavy thing that keeps a boat from drifting away. | boat ship heavy drift stop
bicycle: The thing with two wheels and pedals. | bike pedals ride
bus: The long car that takes many people, and stops a lot. | school stop ride
canoe: The long, thin boat you paddle. | paddle boat lake
elbow pads: What you wear on your arms to roller skate. | skate
engine: The part of a car that makes it go. | motor hood
ferry: The boat that takes cars across the water. | boat cars across
fire truck: The big red truck with the ladder and the siren. | fires firefighters hose engine
gas station: Where you fill up the car. | gasoline fuel pump
headlight: The light on the front of a car. | car night front
helicopter: The one that flies with blades spinning on top. | blades fly chopper
helmet: The hard hat you wear on a bike. | head bike hard
horn: What you honk in a car. | honk beep
hot air balloon: The big, round thing you float in, in a basket. | basket float sky
kayak: The small boat for one, with a double paddle. | paddle boat
license plate: The numbers on the back of a car. | car numbers
map: The paper that shows you the way. | directions roads lost
motorcycle: The loud, heavy bike with an engine. | bike engine loud
parachute: What opens when you jump out of a plane. | jump plane float
passport: The little book you need to go to another country. | travel country border
pickup truck: The one with an open back for carrying things. | truck haul
raft: The flat boat, or the rubber one on a river. | river float
rocket: What goes to the moon. | space moon launch
sailboat: The boat the wind pushes. | wind boat sail
scooter: The thing with a board and handlebars that you push with one foot. | push ride
seat belt: The strap you buckle in the car. | buckle strap car safe
sled: What you ride down a snowy hill. | snow hill slide winter
steering wheel: What you turn to drive. | drive turn
stroller: What you push a baby in. | baby push buggy
submarine: The ship that goes under the water. | under sea navy
subway: The train under a city. | underground train metro
suitcase: What you pack your clothes in for a trip. | travel pack luggage clothes trip
taxi: The yellow car you pay to ride in. | cab yellow
ticket: The piece of paper that lets you on the train or into a show. | train show
tire: The black rubber part around a wheel. | wheel rubber flat car
tractor: The machine a farmer drives. | farm plow
traffic light: The red, yellow and green light at a corner. | stoplight red green
train: What runs on tracks. | tracks railroad
truck: The big one that carries heavy things on the road. | haul big
wheelchair: The chair with wheels. | wheels roll chair
windshield: The big window at the front of a car. | glass car wiper
`],
  outside: ['Outside, and the weather', `
acorn: The nut from an oak tree. | oak squirrel nut
autumn: The season when the leaves fall. | fall leaves season
avalanche: The snow that comes crashing down a mountain. | snow mountain
blizzard: A snowstorm with a strong wind. | snow storm winter
cactus: The desert plant with needles. | desert prickly spines
cloud: The white, fluffy thing in the sky. | sky rain white
constellation: Stars that make a picture. | stars dipper
desert: The hot, dry place full of sand. | sand hot camel
dew: The little drops of water on the grass in the morning. | morning wet grass
drought: A long time with no rain. | dry rain
earthquake: When the ground shakes. | shake ground
eclipse: When the moon covers the sun. | moon sun dark
fence: What goes around a yard. | yard picket
firefly: The little bug that lights up on summer nights. | lightning bug glow
flood: When the water comes up over the land. | water river rain
fog: The gray stuff you cannot see through in the morning. | mist cloud thick
forest: A big place full of trees. | trees woods
garden hose: The long rubber tube you water the plants with. | water spray
glacier: A slow river of ice. | ice
greenhouse: The glass house for plants. | plants glass
hail: Little balls of ice that fall from the sky. | ice storm
hammock: The net bed you hang between two trees. | trees swing nap
hurricane: The huge storm with wind that comes from the sea. | storm wind eye
icicle: The long, pointed ice that hangs from a roof. | frozen hang drip
ivy: The green plant that climbs up walls. | climb wall
lawn mower: The machine that cuts the grass. | grass cut mow
leaf: The flat, green part of a tree that falls off. | tree green
lightning: The bright flash in the sky before the thunder. | flash storm bolt
moon: What shines in the sky at night. | night sky
mountain: A very high, rocky hill. | climb high peak
ocean: The huge, salty water. | sea water waves
petal: One of the soft, colored parts of a flower. | flower rose
puddle: The little pool the rain leaves. | rain splash
rainbow: The bands of color in the sky after the rain. | colors sky arch
rake: The tool you gather leaves with. | leaves
river: The long water that runs to the sea. | water flow
rose: The red flower with thorns, for a sweetheart. | flower thorns red valentine
scarecrow: The straw man in a field. | straw birds field
shadow: The dark shape you make when the sun is behind you. | dark sun shape
shovel: What you dig with. | dig snow dirt
snowman: What you build with three big balls of snow and a carrot. | snow carrot
sprinkler: What sprays water on the lawn. | lawn water
sunflower: The very tall, yellow flower with seeds that turns to the sun. | seeds yellow tall
sunrise: When the sun comes up. | morning dawn
sunset: When the sun goes down and the sky turns orange. | evening
telescope: What you look at the stars with. | stars far away see space
thunder: The loud boom in a storm. | storm loud boom
tornado: The spinning funnel of wind. | twister wind spin funnel
tulip: The spring flower shaped like a cup, from Holland. | spring bulb flower
volcano: The mountain that lava comes out of. | lava erupt
waterfall: Water pouring over a cliff. | cliff niagara water
wreath: The ring of leaves you hang on a door at Christmas. | christmas door ring
`],
  body: ['Parts of you', `
ankle: What joins your foot to your leg. | foot twist leg
beard: The hair on a man's chin. | chin hair shave
chin: The part of your face under your mouth. | face
dimple: The little dent in a cheek when somebody smiles. | cheek smile
ear: What you hear with. | hear sound
elbow: The middle of your arm, where it bends. | arm bend
eyebrow: The line of hair over your eye. | eye hair
eyelash: The tiny hairs around your eye. | blink eye
fingernail: The hard part at the end of a finger. | polish finger
fingerprint: The mark your finger leaves. | finger police mark
forehead: The top of your face, over your eyes. | face head
freckle: A little brown spot on the skin from the sun. | spot skin
heart: What beats in your chest. | beat love chest
heel: The back of your foot. | foot shoe
knee: The middle of your leg, where it bends. | leg bend
knuckle: The bump where a finger bends. | finger crack
lap: What a cat sits on when you sit down. | sit cat
lungs: What you breathe with. | breathe air
mustache: The hair under a man's nose. | lip hair
muscle: What makes you strong. | strong arm
rib: One of the bones around your chest. | bones chest cage
shoulder: The top of your arm. | arm neck
skeleton: All the bones inside you. | bones halloween
spine: The bones down your back. | back bone
stomach: Where your food goes. | belly tummy food
thumb: The short, thick finger. | finger hitchhike
toe: One of the five at the end of your foot. | foot five
tongue: What you taste with, inside your mouth. | mouth taste lick
wrist: What joins your hand to your arm. | hand watch
`],
  feelings: ['Feelings and ideas', `
anniversary: The day each year that you were married. | married year wedding
apology: Saying you are sorry. | sorry
appointment: A time you have agreed to see somebody. | time doctor calendar
argument: When two people disagree out loud. | fight disagree
bargain: Something good at a low price. | cheap price sale
bored: How you feel when there is nothing to do. | nothing dull
brave: Not letting being scared stop you. | courage afraid hero
compliment: Something nice you say about somebody. | nice praise
coincidence: Two things happening at once by chance. | chance same
curious: Wanting to know. | wonder know cat
deja vu: Feeling that this has happened before. | before again feeling
disappointed: How you feel when it is not what you hoped. | sad hoped let down
embarrassed: How you feel when your face turns red. | red face shy
emergency: When you need help right now. | help urgent
exhausted: Very, very tired. | tired worn out
favorite: The one you like best. | best like
generous: Happy to give things away. | give share kind
gossip: Talk about other people. | rumor talk
grateful: Feeling thankful. | thanks thankful
habit: Something you do without thinking, over and over. | always routine
homesick: Missing your home when you are away. | miss home away
impatient: Not able to wait. | wait hurry
invitation: A card that asks you to a party. | party invite
jealous: Wanting what somebody else has. | envy want
lonely: How you feel with nobody around. | alone nobody
lucky: When good things happen by chance. | chance clover
memory: Something you remember. | remember past
nervous: How you feel before a test or a speech. | worried butterflies test
nostalgia: Missing the past, in a warm sort of way. | past miss old days
opinion: What you think about something. | think
patience: Being able to wait. | wait calm
polite: Saying please and thank you. | manners please
promise: Saying you will, and meaning it. | word swear
proud: How you feel when you did something well. | well done
relieved: How you feel when the worry is over. | worry over phew
rumor: Something people say that may not be true. | gossip true
sarcasm: Saying the opposite of what you mean, to be funny. | opposite joke
secret: Something you do not tell anybody. | tell quiet whisper
shy: Quiet with people you do not know. | quiet timid
stubborn: Not willing to change your mind. | mule change mind
surprise: Something you did not expect. | expect party
suspicious: Thinking that somebody is up to something. | trust doubt
vacation: Time away from work. | holiday trip travel
`],
  doing: ['Things people do', `
applaud: To clap your hands after a show. | clap hands
argue: To disagree out loud. | fight disagree
babysit: To look after somebody's children. | children watch
blink: To close and open your eyes quickly. | eyes
borrow: To take something and give it back later. | lend back
brag: To say how great you are. | boast
chew: To use your teeth on food. | teeth gum
crawl: To move on hands and knees, like a baby. | baby knees
daydream: To think of nice things while you should be doing something else. | think dream
dig: To make a hole in the ground. | hole shovel
exaggerate: To make it sound bigger than it was. | bigger story
forgive: To stop being angry with somebody. | sorry angry
giggle: To laugh quietly, in a silly way. | laugh quietly silly
gargle: To make bubbles in your throat with water. | throat mouthwash
hiccup: The little jump in your chest that will not stop. | jump breath
hitchhike: To get a ride by sticking out your thumb. | ride thumb
hug: To put your arms around somebody. | arms squeeze
hum: To sing with your mouth closed. | sing tune
juggle: To keep three balls in the air. | balls air circus
kneel: To get down on your knees. | knees
knit: To make a sweater with two needles and yarn. | needles yarn
lend: To let somebody use what is yours. | borrow
meditate: To sit still and quiet your mind. | quiet calm
mow: To cut the grass. | grass lawn
nap: A short sleep in the day. | sleep
negotiate: To talk until both sides agree. | deal agree
procrastinate: To put things off until later. | later delay
rehearse: To practice for a show. | practice play
shiver: To shake because you are cold. | cold shake
sneeze: What you do when you say achoo. | achoo nose
snore: To make a loud noise while you sleep. | sleep loud
stretch: To reach out your arms and legs when you wake. | arms wake yoga
sweat: What you do when you are hot. | hot perspire
tickle: To touch somebody so they laugh. | laugh touch
translate: To say it in another language. | language
trip: To catch your foot and nearly fall. | fall foot
vote: To choose who wins an election. | election choose
whisper: To talk very quietly. | quiet talk
whistle: To make a tune by blowing through your lips. | lips blow tune
wink: To close one eye at somebody. | eye
yawn: To open your mouth wide when you are tired. | tired mouth sleepy
`],
  longer: ['Words for ideas', `
acronym: A word made from the first letters of other words, like NASA. | initials letters short
acrophobia: Being afraid of heights. | fear high
alibi: Proof that you were somewhere else when it happened. | crime elsewhere excuse
alphabetical: In order from A to Z. | order letters abc
ambidextrous: Able to use both hands equally well. | left right hand write
anonymous: With no name given. | unknown unsigned name
antique: Something old and worth money. | old furniture valuable
arachnophobia: Being afraid of spiders. | fear spider
archaeologist: Someone who digs up things from long ago. | dig ancient bones ruins
autobiography: The story of your own life, written by you. | book memoir life
bankrupt: Having no money left to pay what you owe. | broke debts
biography: The story of somebody's life, written by somebody else. | book life
bilingual: Able to speak two languages. | languages two speak
calligraphy: Beautiful, fancy handwriting. | pen letters ink writing
carnivore: An animal that eats meat. | meat eater
cliche: Something that has been said too many times. | overused saying phrase
claustrophobia: Being afraid of small, closed places. | fear tight space elevator
democracy: Government where the people vote. | vote government
epitaph: The words on a tombstone. | grave stone
etiquette: The rules of good manners. | polite manners fork
eulogy: The kind speech given at a funeral. | funeral speech
extinct: No longer living anywhere, like the dinosaurs. | dinosaur gone died out
genealogy: Finding out who your ancestors were. | family tree ancestors history
herbivore: An animal that eats only plants. | plant eater
hibernate: To sleep all winter, like a bear. | winter sleep bear
hypocrite: Someone who says one thing and does another. | two-faced pretend
hypothesis: A guess that you then test. | guess science experiment
insomnia: Not being able to sleep. | awake night sleep
invisible: Not able to be seen. | unseen see
irony: When the opposite of what you expect happens. | opposite expect funny
metaphor: Saying one thing is another, to describe it. | compare poem
monologue: A long speech by one person. | speech alone stage
mortgage: The loan for buying a house. | loan bank house pay
nocturnal: Awake at night and asleep in the day. | night owl animal
nickname: The short or funny name your friends call you. | name friends short
optimist: Someone who expects things to turn out well. | hopeful bright side glass half full
origami: The art of folding paper into birds and boxes. | fold paper japanese
ornithology: The study of birds. | bird science watch
palindrome: A word that reads the same backward, like level. | backward same spelled
pessimist: Someone who expects things to turn out badly. | gloomy glass half empty
philatelist: Someone who collects stamps. | stamp collector
plagiarism: Copying somebody's writing and saying it is yours. | copy cheat steal
pseudonym: The made-up name an author uses. | pen name fake
rhetorical question: A question you do not expect anybody to answer. | ask answer
sabotage: To wreck something on purpose. | wreck spoil secretly
sleepwalk: To walk around while you are asleep. | walk asleep night
synonym: A word that means the same as another word. | same meaning
antonym: A word that means the opposite. | opposite
homonym: A word that sounds the same as another but means something different. | homophone sound same
thesaurus: The book of words that mean the same. | book words synonyms
twilight: The dim light just after the sun goes down. | dusk evening
unanimous: When everybody agrees. | vote agree all
vegetarian: Someone who does not eat meat. | meat vegetables
ventriloquist: The person who makes a dummy talk without moving their lips. | puppet dummy lips
`],
  fun: ['Music, games and fun', `
accordion: The instrument you squeeze in and out, with keys. | squeeze polka
balloon: The rubber thing you blow up for a party. | party blow pop
banjo: The round, twangy instrument in country music. | country strings
baseball: The game with a bat and four bases. | bat home run
basketball: The game where you throw the ball in a hoop. | hoop bounce tall
bingo: The game where you cover numbers and shout. | numbers card shout
bowling: The game where you roll a heavy ball at ten pins. | pins roll strike
camera: What you take pictures with. | photo picture
card trick: Magic with a deck of cards. | magic
cards: The deck with hearts and spades. | deck hearts spades poker
checkers: The game with red and black pieces that jump. | board jump red black
chess: The game with a king, a queen and knights. | king queen board knight
crossword: The puzzle with squares, and clues across and down. | puzzle clues
dice: The little cubes with dots that you roll. | roll dots cube
doll: The toy that looks like a little person. | toy girl
drum: The instrument you hit with sticks. | sticks beat bang
fireworks: The bright lights and bangs on the Fourth of July. | july bang sky
fishing rod: The long pole you catch fish with. | pole fish hook
flute: The silver instrument you blow across, held sideways. | blow silver
football: The game with touchdowns. | touchdown quarterback helmet
golf: The game where you hit a small white ball into a hole. | hole club ball
guitar: The instrument with six strings. | strings strum
harmonica: The little instrument you blow in and out of. | mouth blow blues
harp: The tall instrument with many strings, that angels play. | angel strings
jigsaw puzzle: The picture cut into pieces. | pieces picture
kite: What you fly on a string in the wind. | wind string fly
marbles: Little glass balls that you roll. | glass balls
merry-go-round: The ride with horses that go up and down in a circle. | carousel horses
microphone: What a singer sings into. | sing voice loud
orchestra: Many people playing violins and horns together. | violins music
piano: The big instrument with black and white keys. | keys play
picnic: Lunch on a blanket on the grass. | basket outside ants
present: The wrapped thing you open on your birthday. | gift wrap birthday
roller coaster: The scary, fast ride with hills. | ride fast scary
saxophone: The curved, gold instrument in jazz. | jazz blow gold
seesaw: The board two children go up and down on. | playground teeter totter
soccer: The game where you kick the ball into a net. | kick goal
souvenir: What you bring back from a trip to remember it. | trip gift shop
swing: The seat on two ropes in a playground. | playground rope
tambourine: The round thing you shake and tap, with little cymbals. | shake jingle
tennis: The game with a racket and a yellow ball. | racket net
tent: What you sleep in when you go camping. | outdoors woods canvas camp
trampoline: What you jump up and down on. | jump bounce
trophy: The gold cup you win. | win prize cup
trumpet: The shiny brass horn with three buttons. | horn brass blow
violin: The instrument you hold under your chin and play with a bow. | bow fiddle chin
xylophone: The instrument with wooden bars that you hit. | bars hit
yo-yo: The toy that goes up and down on a string. | string toy
`],
};

const line = (group) => (text) => {
  const at = text.indexOf(':');
  const [meaning, cues = ''] = text.slice(at + 1).split('|');
  return Object.freeze({ word: text.slice(0, at).trim(), meaning: meaning.trim(), cues: cues.trim(), group });
};

/** The groups, in the order they are offered: `{ id, label }`. */
export const GROUPS = Object.freeze(Object.entries(GROUPS_TEXT).map(([id, [label]]) => Object.freeze({ id, label })));
/** Every word here: `{ word, meaning, cues, group }`. */
export const EVERYDAY = Object.freeze(Object.entries(GROUPS_TEXT).flatMap(([id, [, text]]) => text.trim().split('\n').map(line(id))));
