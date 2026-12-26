// recipes_starter.js -- THE RECIPES THE BOOK COMES WITH: a small first set for somebody new to cooking, easiest first.
//
// WHERE THEY COME FROM: based.cooking, whose README says "This website and all its content is in the public domain" and whose licence
// is the Unlicense; read in a copy at commit a3eca801de59267d54e982a7f7a0e8e043a5532e (2026-10-19). Credit is not asked for and is
// given: the site and the recipe's own writer, on every one. ATTRIBUTIONS.md has the row.
//
// WHAT WE CHANGED, said on each (`changed`): the steps are in plainer words and one thing at a time, amounts are filled in where the
// recipe left them out, and a cooking temperature is the FDA's (recipe.js SAFETY_SOURCE) where there is meat or egg.
//
// *** NOBODY HAS COOKED THESE FOR US. *** The panel says so (STARTER_NOTE). LEFT OUT, and why: the site's roasted chicken breast (it
// takes the chicken out at 155°F, under the FDA's 165°F) and its runny eggs. Two sources asked for more than we can promise: USDA
// MyPlate Kitchen has partners' recipes in it, and NHLBI's are for use in heart-healthy cooking only.

const SITE = 'https://based.cooking';
const from = (page, who) => ({ from: `${who}, based.cooking (public domain)`, url: `${SITE}/${page}` });

export const STARTER_NOTE = 'These come with Nimrod, from based.cooking, where people put recipes in the public domain. We put the steps in plainer words and have not cooked them ourselves.';

export const STARTERS = Object.freeze([
  {
    id: 'starter:oats', title: 'Oatmeal', serves: '1', time: 'about 10 minutes', ...from('oats', 'Martin Chrzanowski'), changed: 'The amounts are for one bowl.',
    ingredients: ['1 cup water', '1 pinch salt', '½ cup rolled oats', 'Sliced banana, berries or cinnamon, if you like'],
    steps: ['Put the water and the salt in a small pot. Heat it until it boils.', 'Stir in the oats and turn the heat down to medium.',
      'Cook, stirring now and then, until most of the water is gone.', 'Turn off the heat. Put the oats in a bowl and add what you like on top. It is hot, so wait a minute before you eat.'],
    notes: '',
  },
  {
    id: 'starter:eggs', title: 'Scrambled eggs', serves: '1', time: 'about 5 minutes', ...from('eggs', 'Martin Chrzanowski'),
    changed: 'The amounts are ours. We say to cook the eggs until they are firm.',
    ingredients: ['2 eggs', '1 teaspoon butter', '1 pinch salt', '1 pinch pepper'],
    steps: ['Crack the eggs into a bowl. Take out any bits of shell and stir the eggs with a fork until they are one color.', 'Wash your hands.',
      'Put the butter in a pan on medium heat until it melts.', 'Pour in the eggs. Wait about 20 seconds.',
      'Push the cooked egg to the middle with a spatula and let the runny egg flow to the edge. Keep doing this.', 'Stop when none of the egg is runny. Turn off the heat.', 'Add the salt and pepper.'],
    notes: '',
  },
  {
    id: 'starter:guacamole', title: 'Guacamole', serves: '2', time: 'about 10 minutes', ...from('guacamole', 'Yaroslav Smirnov'), changed: 'We gave an amount for the cilantro and the salt.',
    ingredients: ['2 ripe avocados', '1 lime', '¼ onion', '1 small tomato', '2 tablespoons cilantro leaves', '1 pinch salt', '1 pinch black pepper', 'Tortilla chips, to eat with it'],
    steps: ['Cut each avocado in half around the pit and twist the halves apart. Scoop the pit out with a spoon.', 'Scoop the soft green part into a bowl.', 'Cut the lime in half and squeeze the juice in.',
      'Mash with a fork.', 'Chop the onion, the tomato and the cilantro into small pieces. Stir them in.', 'Add the salt and pepper. Taste it, and add more if you like.'],
    notes: 'Eat it the same day. It turns brown after a few hours.',
  },
  {
    id: 'starter:rice', title: 'Rice in a pot', serves: '3', time: 'about 25 minutes', ...from('rice', 'Luke Smith'), changed: 'The amounts are ours, at its two cups of water for each cup of rice.',
    ingredients: ['1 cup white rice', '2 cups water', '1 pinch salt'],
    steps: ['Put the rice, the water and the salt in a pot that has a lid.', 'Put the lid on. Turn the heat to high.', 'When you hear it bubbling, turn the heat down to low.',
      'Leave it for about 20 minutes with the lid on, until the water is gone.', 'Turn off the heat. Tilt the lid away from you when you take it off: the steam is hot.'],
    notes: '',
  },
  {
    id: 'starter:beans', title: 'Three bean salad', serves: '8', time: '10 minutes, then 1 hour in the refrigerator', ...from('bean-salad', 'Joel Maxuel'), changed: 'Only the wording.',
    ingredients: ['⅓ cup olive, canola or sunflower oil', '½ cup cider vinegar', '1 teaspoon salt', '½ teaspoon pepper', '¼ cup sugar', '½ teaspoon celery seed', '1 can cut green beans', '1 can yellow wax beans',
      '1 can red kidney beans', '1 carrot, thinly sliced', '1 small onion, chopped', '1 bell pepper, chopped'],
    steps: ['Put the oil, vinegar, salt, pepper, sugar and celery seed in a big bowl. Whisk them together.', 'Open the cans and pour the beans into a strainer in the sink. Rinse them under cold water.',
      'Add the carrot, onion and bell pepper to the bowl.', 'Add the beans and stir gently.', 'Cover it and put it in the refrigerator for at least 1 hour. Stir it now and then.'],
    notes: 'Black beans and chickpeas work in it too.',
  },
  {
    id: 'starter:toast', title: 'French toast', serves: '1', time: 'about 30 minutes', ...from('french-toast', 'Ryan Wilson'), changed: 'We gave an amount for the butter, and say to cook it until no egg is runny.',
    ingredients: ['2 eggs', '½ cup milk', '5 slices bread', '1 tablespoon butter', 'Maple syrup, if you like'],
    steps: ['Crack the eggs into a wide bowl. Add the milk and whisk until it is one color. Wash your hands.', 'Put some of the butter in a pan on medium-low heat until it melts.',
      'Dip a slice of bread in the egg, one side and then the other. Let the extra drip off.', 'Put it in the pan. Cook until the bottom is golden brown, then turn it over and do the other side. No egg should be runny.',
      'Do the same with the rest of the bread. Add more butter when the pan looks dry.', 'Put syrup on it, if you like.'],
    notes: '',
  },
  {
    id: 'starter:pancakes', title: 'Banana pancakes', serves: '4', time: 'about 20 minutes', ...from('banana-pancakes', 'Ricky Linden'), changed: 'We gave an amount for the salt and the butter.',
    ingredients: ['1 cup flour', '1 tablespoon sugar', '2 teaspoons baking powder', '1 pinch salt', '1 cup milk', '1 egg', '2 very ripe bananas', '1 tablespoon butter'],
    steps: ['Mix the flour, sugar, baking powder and salt in a big bowl.', 'Add the milk and the egg. Whisk until there are no lumps.', 'Mash the bananas with a fork and stir them in.',
      'Put some of the butter in a pan on medium heat until it melts.', 'Pour in a small puddle of batter for each pancake. Wait until little bubbles show on top, 2 to 5 minutes.',
      'Turn them over. Cook until the bottom is brown and the middle is not wet.', 'Do the same with the rest of the batter. Add more butter when the pan looks dry.'],
    notes: '',
  },
  {
    id: 'starter:spaghetti', title: 'Spaghetti with garlic and oil', serves: '4', time: 'about 20 minutes', ...from('aglio-e-olio', 'robert5800'), changed: 'We added how to boil the spaghetti.',
    ingredients: ['1 pound (500 g) spaghetti', '½ cup (110 g) olive oil', '5 to 6 cloves garlic', '¼ teaspoon red pepper flakes', '1 bunch parsley'],
    steps: ['Fill a big pot with water and heat it until it boils. Put in the spaghetti and cook it for the time on the package.', 'While it cooks, slice the garlic thin and chop the parsley.',
      'Put the oil and the garlic in a wide pan on medium heat. Cook until the garlic is light gold. It burns fast, so stay with it.', 'Add the red pepper flakes and turn the heat to low.',
      'Dip a mug in the pasta pot and keep a cup of the water. Then drain the spaghetti. Pour away from you: the steam is hot.', 'Put the spaghetti in the pan with some of the water you kept. Stir it well until it looks shiny.',
      'Turn off the heat. Stir in the parsley. Add salt if it needs it.'],
    notes: '',
  },
  {
    id: 'starter:taco', title: 'Taco meat', serves: '4', time: 'about 35 minutes', ...from('taco-meat', 'Elias Howell'),
    changed: 'How many it serves is ours. The cooking temperatures are the FDA’s: 160°F for ground beef, 165°F for ground turkey.',
    ingredients: ['1 pound (500 g) ground beef or turkey', '1 medium onion, chopped small', '1 medium tomato, chopped', '1 teaspoon chili powder', '1 teaspoon oregano', '¼ teaspoon cumin', '1 dash pepper', 'Taco shells or tortillas'],
    steps: ['Put the meat and the onion in a pan on medium heat. Break the meat up with a spoon. Wash your hands after you touch raw meat.', 'Cook until no pink is left. Tip the fat into an old can, not down the sink.',
      'Stir in the tomato, chili powder, oregano, cumin and pepper.', 'Put a lid on and turn the heat to low. Cook for 20 minutes. Stir it now and then, and add a little water if it looks dry.',
      'Check it with a food thermometer: 160°F (71°C) for beef, 165°F (74°C) for turkey.', 'Put it in the taco shells.'],
    notes: '',
  },
  {
    id: 'starter:casserole', title: 'Chicken and rice casserole', serves: '4', time: 'about 45 minutes', ...from('easy-chicken-and-rice-casserole', 'Joel Maxuel'),
    changed: 'We added the temperature to check: 165°F, the FDA’s for a casserole.',
    ingredients: ['2 tablespoons butter', '½ cup chopped onion', '½ cup chopped celery', '2 cups cooked chicken, chopped', '1¾ cups hot water', '⅔ cup long grain white rice', '1 can (10 oz) mushrooms, with their liquid', '1 cup frozen peas and carrots',
      '1 teaspoon dried thyme and rosemary'],
    steps: ['Turn the oven on to 350°F (177°C).', 'Melt the butter in a big pan on medium heat. Cook the onion and celery in it until they are soft.', 'Stir in everything else.',
      'Pour it into a baking dish that holds 8 cups. Cover it with a lid or foil.', 'Bake for about 30 minutes, until the rice is soft.', 'Check the middle with a food thermometer: 165°F (74°C). The dish is hot, so use oven gloves.'],
    notes: 'The chicken goes in already cooked. This is a good use for leftovers.',
  },
  {
    id: 'starter:bread', title: 'Banana bread', serves: '1 loaf', time: 'about 1 hour 15 minutes', ...from('banana-bread', 'Martin Chrzanowski'), changed: 'We say to melt the butter.',
    ingredients: ['2 cups flour', '1½ teaspoons baking powder', '½ teaspoon baking soda', '1 teaspoon cinnamon', '¼ teaspoon nutmeg', '¼ teaspoon ginger', '¼ teaspoon salt', '1½ cups mashed banana', '2 eggs', '1 cup sugar',
      '½ cup butter, melted', '¼ cup chopped walnuts, if you like'],
    steps: ['Turn the oven on to 350°F (177°C). Rub a little butter or oil inside a loaf pan.', 'Mix the eggs, banana, butter and sugar in one bowl.', 'Mix the flour, baking powder, baking soda, cinnamon, nutmeg, ginger and salt in another bowl.',
      'Pour the wet bowl into the dry one, a little at a time. Stir until no dry flour is left. Stir in the walnuts.', 'Pour it into the loaf pan.', 'Bake for about 1 hour. It is done when a toothpick pushed into the middle comes out clean.',
      'Take it out with oven gloves. Let it cool before you slice it.'],
    notes: '1½ cups of mashed banana is about 4 or 5 bananas.',
  },
]);
