import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Link,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  ListSubheader,
  MenuItem,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { motion } from 'framer-motion';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { NumberStepper } from '../fitness/NumberStepper';
import { useFood } from '../food/FoodContext';
import { useSnackbar } from '../layout/Snackbar';
import { BarcodeLookup } from './BarcodeLookup';
import { RestaurantStep } from './RestaurantStep';
import { chainOf, searchMenu } from './restaurants/index';
import type { MenuItem as RestaurantItem } from './restaurants/types';
import { FoodFormDialog } from './FoodFormDialog';
import { AlsoAddPicker, addToAll, useAlsoAdd } from './MultiAdd';
import {
  DIET,
  MEALS,
  frequentFoods,
  mealPrepSnapshot,
  nutrientsFor,
  unitsFor,
  type Food,
  type MealSlot,
} from './foodLog';
import {
  defaultQuantity,
  fromEntry,
  fromFood,
  loggedBefore,
  pickForFood,
  pickForMenuItem,
  picksKcal,
  preferredUnit,
  togglePick,
  upsertPick,
  type FoodPick,
  type PickInput,
} from './picks';
import { useSettings } from '../settings/SettingsContext';
import { useNutrition } from './NutritionContext';
import { CATEGORY_ORDER } from './reference/catalog';
import { dietAllowed, searchFoods, type DietFilter } from './search';

type Mode = 'search' | 'scan' | 'out' | 'quick' | 'mealprep';

/** Search your foods, quick-add, or add a meal-prep delivery: everything lands in the same log. */
export function AddFoodSheet({ open, day, meal: initialMeal, onClose }: { open: boolean; day: string; meal: MealSlot; onClose: () => void }) {
  const phone = useMediaQuery(useTheme().breakpoints.down('sm'));
  const [mode, setMode] = useState<Mode>('search');
  const hidePrep = useSettings().settings.hiddenModules.includes('/food');
  const [meal, setMeal] = useState<MealSlot>(initialMeal);
  const [picked, setPicked] = useState<{ food: Food; quantity?: number; unit?: string } | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const [copying, setCopying] = useState<Food | null>(null);
  const [menuItem, setMenuItem] = useState<RestaurantItem | null>(null);
  // Ticked foods live here, so they survive searching, the portion step and creating a new food.
  const [picks, setPicks] = useState<FoodPick[]>([]);
  const { data } = useNutrition();
  const toast = useSnackbar();

  const close = () => {
    setPicked(null);
    setPicks([]);
    setMenuItem(null);
    setMode('search');
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      fullScreen={phone}
      fullWidth
      maxWidth="sm"
      aria-labelledby="add-food-title"
      TransitionProps={{ onEnter: () => setMeal(initialMeal) }}
      PaperProps={{ sx: { minHeight: { sm: 560 } } }}
    >
      <DialogTitle id="add-food-title" sx={{ display: 'flex', alignItems: 'center', gap: 1, pb: 1 }}>
        {picked && (
          <IconButton aria-label="Back to search" onClick={() => setPicked(null)} edge="start">
            <ArrowBackRoundedIcon />
          </IconButton>
        )}
        <Box sx={{ flexGrow: 1 }}>Add to</Box>
        <TextField select size="small" value={meal} onChange={(e) => setMeal(e.target.value as MealSlot)} aria-label="Meal" sx={{ minWidth: 150 }}>
          {MEALS.map((m) => (
            <MenuItem key={m.key} value={m.key}>
              {m.emoji} {m.label}
            </MenuItem>
          ))}
        </TextField>
        <Button onClick={close}>Done</Button>
      </DialogTitle>
      <DialogContent sx={{ pt: 0 }}>
        {/* No exit wait: switching steps is instant, the new step just slides in. */}
          {picked ? (
            <motion.div key="portion" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
              <PortionStep
                food={picked.food}
                quantity={picked.quantity}
                unit={picked.unit}
                day={day}
                meal={meal}
                ticked={picks.some((p) => p.key === picked.food.id)}
                others={picks.filter((p) => p.key !== picked.food.id).length}
                onTick={(input) => {
                  setPicks((ps) => upsertPick(ps, { key: picked.food.id, input }));
                  setPicked(null);
                }}
                onAdded={() => setPicked(null)}
                onCopy={(f) => setCopying(f)}
              />
            </motion.div>
          ) : (
            <motion.div key="list" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
              <Tabs value={mode} onChange={(_, v) => setMode(v)} variant="fullWidth" sx={{ mb: 1.5 }}>
                <Tab value="search" label="🔎 Foods" sx={{ minWidth: 0, px: 0.5 }} />
                <Tab value="scan" label="📷 Scan" sx={{ minWidth: 0, px: 0.5 }} />
                <Tab value="out" label="🍽️ Out" sx={{ minWidth: 0, px: 0.5 }} />
                <Tab value="quick" label="⚡ Quick" sx={{ minWidth: 0, px: 0.5 }} />
                {!hidePrep && <Tab value="mealprep" label="🚚 Prep" sx={{ minWidth: 0, px: 0.5 }} />}
              </Tabs>
              {mode === 'search' && (
                <SearchStep
                  day={day}
                  meal={meal}
                  picks={picks}
                  setPicks={setPicks}
                  onPick={(food, quantity, unit) => setPicked({ food, quantity, unit })}
                  onCreate={(name) => setCreating(name)}
                  onAddedAll={close}
                  onPickMenu={(item) => {
                    setMenuItem(item);
                    setMode('out');
                  }}
                />
              )}
              {mode === 'out' && <RestaurantStep key={menuItem?.id ?? 'menu'} day={day} meal={meal} filter={readFilter()} initialItem={menuItem} />}
              {mode === 'scan' && <BarcodeLookup onFood={(food) => setPicked({ food })} />}
              {mode === 'quick' && <QuickAdd day={day} meal={meal} />}
              {mode === 'mealprep' && <MealPrepStep day={day} meal={meal} />}
            </motion.div>
          )}
      </DialogContent>
      <FoodFormDialog
        open={creating !== null || copying !== null}
        food={null}
        copyFrom={copying ?? undefined}
        initialName={creating ?? ''}
        onClose={(saved) => {
          setCreating(null);
          setCopying(null);
          if (!saved) return;
          if (picks.length > 0) {
            // Already ticking: the new food joins the ticks, and nothing ticked is lost.
            setPicks((ps) => upsertPick(ps, pickForFood(saved, data!.entries)));
            toast(`☑️ ${saved.name} created and ticked`);
          } else setPicked({ food: saved });
        }}
      />
    </Dialog>
  );
}

const FILTERS: { key: DietFilter; label: string }[] = [
  { key: 'veg', label: '🟢 Veg' },
  { key: 'egg', label: '🥚 + Egg' },
  { key: 'all', label: '🍗 All' },
];
const FILTER_KEY = 'tracker.nutrition.dietFilter';
const readFilter = (): DietFilter => {
  try {
    const v = localStorage.getItem(FILTER_KEY);
    return v === 'veg' || v === 'egg' || v === 'all' ? v : 'all';
  } catch {
    return 'all';
  }
};

function TickBox({ checked, name, onToggle }: { checked: boolean; name: string; onToggle: () => void }) {
  return <Checkbox edge="end" checked={checked} onChange={onToggle} inputProps={{ 'aria-label': `${checked ? 'Untick' : 'Tick'} ${name}` }} />;
}

function FoodRow({ f, onPick, checked, onToggle }: { f: Food; onPick: (f: Food) => void; checked: boolean; onToggle: () => void }) {
  return (
    <ListItem disablePadding secondaryAction={<TickBox checked={checked} name={f.name} onToggle={onToggle} />}>
      <ListItemButton onClick={() => onPick(f)} sx={{ borderRadius: 1 }}>
        <ListItemText
          primary={
            <>
              {f.diet && <span aria-label={DIET[f.diet].label}>{DIET[f.diet].emoji} </span>}
              {f.name}
              {f.brand && (
                <Typography component="span" variant="caption" color="text.secondary">
                  {' '}
                  · {f.brand}
                </Typography>
              )}
            </>
          }
          secondary={`${Math.round(f.kcal)} kcal · P ${f.protein} · C ${f.carbs} · F ${f.fat} ${f.basis === 'serving' ? 'per serving' : f.basis === '100ml' ? 'per 100 ml' : 'per 100 g'}${
            f.portions[0] ? ` · ${f.portions[0].label} = ${Math.round((f.kcal * f.portions[0].grams) / 100)} kcal` : ''
          }`}
        />
        <Chip
          size="small"
          variant="outlined"
          label={f.user_id ? 'Mine' : f.verification === 'official' ? 'Official' : 'Estimated'}
          color={f.user_id ? 'secondary' : f.verification === 'official' ? 'success' : 'default'}
          sx={{ ml: 1, flexShrink: 0 }}
        />
      </ListItemButton>
    </ListItem>
  );
}

/** A food you've had before (Frequent, or found by search): tick it, or tap to change the amount. */
function PastRow({ name, secondary, checked, onToggle, onOpen }: { name: string; secondary: string; checked: boolean; onToggle: () => void; onOpen: () => void }) {
  return (
    <ListItem disablePadding secondaryAction={<TickBox checked={checked} name={name} onToggle={onToggle} />}>
      <ListItemButton onClick={onOpen} sx={{ borderRadius: 1 }}>
        <ListItemText primary={name} secondary={secondary} />
      </ListItemButton>
    </ListItem>
  );
}

const amountOf = (i: PickInput) => (i.source === 'food' || i.source === 'restaurant' ? `${i.quantity} × ${i.unit} · ` : '');
const daysAgo = (day: string, today: string) => {
  const d = Math.round((new Date(today).getTime() - new Date(day).getTime()) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
};

function SearchStep({
  day,
  meal,
  picks,
  setPicks,
  onPick,
  onCreate,
  onAddedAll,
  onPickMenu,
}: {
  day: string;
  meal: MealSlot;
  picks: FoodPick[];
  setPicks: Dispatch<SetStateAction<FoodPick[]>>;
  onPick: (f: Food, quantity?: number, unit?: string) => void;
  onCreate: (name: string) => void;
  onAddedAll: () => void;
  onPickMenu: (item: RestaurantItem) => void;
}) {
  const { data, addEntry } = useNutrition();
  const toast = useSnackbar();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<DietFilter>(readFilter);
  const [category, setCategory] = useState<string | null>(null);
  const foods = data!.foods;
  const entries = data!.entries;
  const foodById = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const frequent = useMemo(() => frequentFoods(entries, day, meal), [entries, day, meal]);
  const [adding, setAdding] = useState(false);
  const pickedKcal = picksKcal(picks);
  const results = useMemo(() => searchFoods(foods, q, filter), [foods, q, filter]);
  const before = useMemo(() => loggedBefore(entries, day, q, new Set(results.map((f) => f.id))), [entries, day, q, results]);
  const menuHits = useMemo(() => searchMenu(q).filter((i) => dietAllowed(i.diet, filter)).slice(0, 8), [q, filter]);
  const categories = useMemo(() => {
    const present = new Set(foods.map((f) => f.category).filter((c): c is string => Boolean(c)));
    return [...(CATEGORY_ORDER as string[]).filter((c) => present.has(c)), ...[...present].filter((c) => !(CATEGORY_ORDER as string[]).includes(c))];
  }, [foods]);
  const inCategory = category ? foods.filter((f) => f.category === category && dietAllowed(f.diet, filter)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const searching = Boolean(q.trim());

  const isTicked = (key: string) => picks.some((p) => p.key === key);
  const toggle = (pick: FoodPick) => setPicks((ps) => togglePick(ps, pick));
  const toggleFood = (f: Food) => toggle(pickForFood(f, entries));

  // Ticked foods not on screen right now (picked under another search, or just created) stay listed on top.
  const shown = new Set<string>(
    searching
      ? [...results.map((f) => f.id), ...before.map((b) => b.key), ...menuHits.map((i) => pickForMenuItem(i).key)]
      : category
        ? inCategory.map((f) => f.id)
        : frequent.map((f) => f.key),
  );
  const offScreen = picks.filter((p) => !shown.has(p.key));

  const chooseFilter = (f: DietFilter) => {
    setFilter(f);
    try {
      localStorage.setItem(FILTER_KEY, f);
    } catch {
      /* private mode: keep it for this session only */
    }
  };

  const again = async (input: PickInput) => {
    try {
      await addEntry({ ...input, day, meal });
      toast(`✅ ${input.name} added`);
    } catch (e) {
      toast(`Not saved: ${e instanceof Error ? e.message : 'error'}`, { severity: 'error' });
    }
  };
  /** Open the amount step at the ticked amount if it's ticked, else at the amount you had it last. */
  const open = (key: string, fallback: PickInput) => {
    const input = picks.find((p) => p.key === key)?.input ?? fallback;
    const food = input.food_id ? foodById.get(input.food_id) : undefined;
    if (food) onPick(food, input.quantity, input.unit);
    else void again(input);
  };
  const addTicked = async () => {
    setAdding(true);
    let done = 0;
    try {
      for (const p of picks) {
        await addEntry({ ...p.input, day, meal });
        done += 1;
      }
      toast(`✅ ${done} ${done === 1 ? 'food' : 'foods'} added · ${pickedKcal} kcal`);
      setPicks([]);
      onAddedAll();
    } catch (e) {
      setPicks(picks.slice(done));
      toast(`${done} of ${picks.length} added, then: ${e instanceof Error ? e.message : 'error'}`, { severity: 'error' });
    } finally {
      setAdding(false);
    }
  };

  return (
    <Stack spacing={1}>
      <TextField
        autoFocus
        placeholder="Search: dal, roti, paneer, chai…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setCategory(null);
        }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon /></InputAdornment> }}
      />
      <Box sx={{ display: 'flex', gap: 0.75 }} role="group" aria-label="Diet filter">
        {FILTERS.map((f) => (
          <Chip key={f.key} size="small" label={f.label} color={filter === f.key ? 'secondary' : 'default'} variant={filter === f.key ? 'filled' : 'outlined'} onClick={() => chooseFilter(f.key)} />
        ))}
      </Box>
      <List dense disablePadding>
        {offScreen.length > 0 && <ListSubheader disableSticky>☑️ Ticked</ListSubheader>}
        {offScreen.map((p) => (
          <PastRow
            key={p.key}
            name={p.input.name}
            secondary={`${amountOf(p.input)}${p.input.kcal} kcal · ${p.input.protein} g protein`}
            checked
            onToggle={() => toggle(p)}
            onOpen={() => open(p.key, p.input)}
          />
        ))}
        {!searching && !category && frequent.length > 0 && <ListSubheader disableSticky>Frequent · tick several to add together</ListSubheader>}
        {!searching &&
          !category &&
          frequent.map((f) => (
            <PastRow
              key={f.key}
              name={f.name}
              secondary={`${f.food_id && foodById.has(f.food_id) ? `${f.last.quantity} × ${f.last.unit}` : 'tap to add again'} · ${f.last.kcal} kcal · ${f.last.protein} g protein · ${f.count}× in 30 days`}
              checked={isTicked(f.key)}
              onToggle={() => toggle({ key: f.key, input: fromEntry(f.last) })}
              onOpen={() => open(f.key, fromEntry(f.last))}
            />
          ))}
        {searching && before.length > 0 && <ListSubheader disableSticky>🕘 You’ve had before</ListSubheader>}
        {searching &&
          before.map((b) => (
            <PastRow
              key={b.key}
              name={b.name}
              secondary={`${amountOf(b.last)}${b.last.kcal} kcal · last ${daysAgo(b.last.day, day)} · ${b.count}×`}
              checked={isTicked(b.key)}
              onToggle={() => toggle({ key: b.key, input: fromEntry(b.last) })}
              onOpen={() => open(b.key, fromEntry(b.last))}
            />
          ))}
        {searching && results.length > 0 && before.length > 0 && <ListSubheader disableSticky>Foods</ListSubheader>}
        {searching && results.map((f) => <FoodRow key={f.id} f={f} onPick={(x) => open(x.id, pickForFood(x, entries).input)} checked={isTicked(f.id)} onToggle={() => toggleFood(f)} />)}
        {searching && menuHits.length > 0 && <ListSubheader disableSticky>Restaurants</ListSubheader>}
        {searching &&
          menuHits.map((i) => {
            const pick = pickForMenuItem(i);
            return (
              <ListItem key={i.id} disablePadding secondaryAction={<TickBox checked={isTicked(pick.key)} name={i.name} onToggle={() => toggle(pick)} />}>
                <ListItemButton onClick={() => onPickMenu(i)} sx={{ borderRadius: 1 }}>
                  <ListItemText
                    primary={`${DIET[i.diet].emoji} ${i.name}`}
                    secondary={`${chainOf(i.chain).emoji} ${chainOf(i.chain).name} · ${Math.round(i.options[0].kcal)} kcal${i.options.length > 1 ? ` · ${i.options.length} sizes (tick = ${i.options[0].label})` : ''}`}
                  />
                  <Chip size="small" variant="outlined" color="success" label="Official" sx={{ ml: 1, flexShrink: 0 }} />
                </ListItemButton>
              </ListItem>
            );
          })}
        {category && (
          <ListSubheader disableSticky sx={{ display: 'flex', alignItems: 'center' }}>
            <Box sx={{ flexGrow: 1 }}>{category}</Box>
            <Button size="small" onClick={() => setCategory(null)}>
              All categories
            </Button>
          </ListSubheader>
        )}
        {inCategory.map((f) => (
          <FoodRow key={f.id} f={f} onPick={(x) => open(x.id, pickForFood(x, entries).input)} checked={isTicked(f.id)} onToggle={() => toggleFood(f)} />
        ))}
      </List>
      {!searching && !category && categories.length > 0 && (
        <Box>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            Browse
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 0.75 }}>
            {categories.map((c) => (
              <Chip key={c} label={c} variant="outlined" onClick={() => setCategory(c)} />
            ))}
          </Box>
        </Box>
      )}
      {searching && results.length === 0 && menuHits.length === 0 && before.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No match{filter !== 'all' ? ' with this diet filter' : ''}. Create it once and it’s yours from then on, or use Quick add.
          {picks.length > 0 ? ' What you’ve ticked stays ticked.' : ''}
        </Typography>
      )}
      <Button startIcon={<AddRoundedIcon />} onClick={() => onCreate(q.trim())} sx={{ alignSelf: 'flex-start' }}>
        {q.trim() ? `Create “${q.trim()}”` : 'Create a food'}
      </Button>
      {picks.length > 0 && (
        <Box sx={{ position: 'sticky', bottom: 0, zIndex: 1, py: 1, bgcolor: 'background.paper', display: 'flex', gap: 1 }}>
          <Button variant="contained" size="large" fullWidth disabled={adding} onClick={() => void addTicked()} sx={{ minHeight: 52 }}>
            Add {picks.length} {picks.length === 1 ? 'food' : 'foods'} · {pickedKcal} kcal
          </Button>
          <Button onClick={() => setPicks([])} disabled={adding} sx={{ flexShrink: 0 }}>
            Clear
          </Button>
        </Box>
      )}
    </Stack>
  );
}

function PortionStep({
  food,
  quantity,
  unit,
  day,
  meal,
  ticked = false,
  others = 0,
  onTick,
  onAdded,
  onCopy,
}: {
  food: Food;
  quantity?: number;
  unit?: string;
  day: string;
  meal: MealSlot;
  /** This food is already ticked / how many other foods are. */
  ticked?: boolean;
  others?: number;
  onTick?: (input: PickInput) => void;
  onAdded: () => void;
  onCopy?: (f: Food) => void;
}) {
  const { addEntry } = useNutrition();
  const toast = useSnackbar();
  const units = unitsFor(food);
  const preferred = preferredUnit(food, unit);
  const [unitKey, setUnitKey] = useState(preferred.key);
  const [qty, setQty] = useState(quantity ?? defaultQuantity(preferred.key));
  // Once something is ticked, ticking is the main action: everything goes in together.
  const ticking = Boolean(onTick) && (ticked || others > 0);
  const [busy, setBusy] = useState(false);
  const also = useAlsoAdd(day, meal);
  const grams = unitKey === 'g' || unitKey === 'ml';
  const { nutrients, grams: weight } = nutrientsFor(food, qty || 0, unitKey);

  const add = async () => {
    if (!(qty > 0)) return toast('Enter how much you had.', { severity: 'info' });
    setBusy(true);
    try {
      const targets = ticking ? [{ day, meal }] : also.targets;
      await addToAll(targets, fromFood(food, qty, unitKey), addEntry);
      toast(targets.length > 1 ? `✅ ${food.name} added to ${also.targets.length} meals` : `✅ ${food.name} · ${nutrients.kcal} kcal`);
      onAdded();
    } catch (e) {
      toast(`Not saved: ${e instanceof Error ? e.message : 'error'}`, { severity: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const tick = () => {
    if (!(qty > 0)) return toast('Enter how much you had.', { severity: 'info' });
    onTick?.(fromFood(food, qty, unitKey));
  };

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h6" component="p">
          {food.diet && `${DIET[food.diet].emoji} `}
          {food.name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {food.brand ? `${food.brand} · ` : ''}
          {food.user_id ? 'Your values' : food.verification === 'official' ? 'Official values' : 'Estimated values'}
        </Typography>
        {food.notes && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 0.5 }}>
            {food.notes}
            {food.source_url && (
              <>
                {' '}
                <Link href={food.source_url} target="_blank" rel="noopener noreferrer">
                  Source
                </Link>
              </>
            )}
          </Typography>
        )}
        {!food.user_id && onCopy && (
          <Button size="small" sx={{ mt: 0.5, px: 0 }} onClick={() => onCopy(food)}>
            ✏️ Make my version (the original stays as it is)
          </Button>
        )}
      </Box>
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: '1fr 1fr', alignItems: 'center' }}>
        <NumberStepper label="Amount" unit={grams ? unitKey : '×'} value={qty} step={grams ? 10 : 0.5} max={grams ? 5000 : 50} decimals={grams ? 0 : 1} onChange={setQty} />
        <TextField
          select
          size="small"
          label="Unit"
          value={unitKey}
          onChange={(e) => {
            const next = e.target.value;
            setUnitKey(next);
            setQty(next === 'g' || next === 'ml' ? 100 : 1);
          }}
        >
          {units.map((u) => (
            <MenuItem key={u.key} value={u.key}>
              {u.label}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      <motion.div key={`${qty}-${unitKey}`} initial={{ scale: 0.98, opacity: 0.6 }} animate={{ scale: 1, opacity: 1 }}>
        <Box sx={{ p: 1.5, borderRadius: 1, bgcolor: (t) => t.tracker.tonal, display: 'grid', gap: 0.5, gridTemplateColumns: 'repeat(4, 1fr)', textAlign: 'center' }}>
          {[
            ['kcal', nutrients.kcal],
            ['protein', `${nutrients.protein} g`],
            ['carbs', `${nutrients.carbs} g`],
            ['fat', `${nutrients.fat} g`],
          ].map(([k, v]) => (
            <Box key={k}>
              <Typography sx={{ fontWeight: 800 }}>{v}</Typography>
              <Typography variant="caption" color="text.secondary">
                {k}
              </Typography>
            </Box>
          ))}
        </Box>
      </motion.div>
      {weight !== null && !grams && (
        <Typography variant="caption" color="text.secondary">
          = {weight} {food.basis === '100ml' ? 'ml' : 'g'}
          {nutrients.fibre ? ` · fibre ${nutrients.fibre} g` : ''}
        </Typography>
      )}
      {ticking ? (
        <>
          <Button variant="contained" size="large" onClick={tick} sx={{ minHeight: 52 }}>
            {ticked ? `☑️ Keep ticked · ${nutrients.kcal} kcal` : `☑️ Tick it · ${others + 1} ticked`}
          </Button>
          <Button onClick={() => void add()} disabled={busy}>
            Add only this now · {nutrients.kcal} kcal
          </Button>
        </>
      ) : (
        <>
          <AlsoAddPicker state={also} />
          <Button variant="contained" size="large" onClick={() => void add()} disabled={busy} sx={{ minHeight: 52 }}>
            {also.targets.length > 1 ? `Add to ${also.targets.length} meals · ${nutrients.kcal} kcal each` : `Add · ${nutrients.kcal} kcal`}
          </Button>
          {onTick && <Button onClick={tick}>☑️ Tick it and pick more</Button>}
        </>
      )}
    </Stack>
  );
}

function QuickAdd({ day, meal }: { day: string; meal: MealSlot }) {
  const { addEntry } = useNutrition();
  const toast = useSnackbar();
  const [f, setF] = useState({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
  const also = useAlsoAdd(day, meal);
  const n = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : 0);
  const add = async () => {
    if (!f.name.trim()) return toast('Give it a name so you can find it later.', { severity: 'info' });
    const values = { kcal: n(f.kcal), protein: n(f.protein), carbs: n(f.carbs), fat: n(f.fat) };
    if (Object.values(values).some((v) => !(v >= 0)) || values.kcal <= 0) return toast('Enter calories (and any macros you know).', { severity: 'info' });
    try {
      await addToAll(also.targets, { ...values, fibre: 0, sugar: null, sodium_mg: null, food_id: null, meal_log_id: null, source: 'quick', name: f.name.trim(), quantity: 1, unit: 'serving', grams: null, verification: 'user' }, addEntry);
      toast(also.targets.length > 1 ? `✅ ${f.name.trim()} added to ${also.targets.length} meals` : `✅ ${f.name.trim()} · ${values.kcal} kcal`);
      setF({ name: '', kcal: '', protein: '', carbs: '', fat: '' });
      also.reset();
    } catch (e) {
      toast(`Not saved: ${e instanceof Error ? e.message : 'error'}`, { severity: 'error' });
    }
  };
  return (
    <Stack spacing={1.5}>
      <Typography variant="body2" color="text.secondary">
        For a one-off: wedding food, a friend’s cooking. It counts toward today; it isn’t saved as a food.
      </Typography>
      <TextField label="What was it?" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(2, 1fr)' }}>
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map((k) => (
          <TextField key={k} size="small" label={k === 'kcal' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)} (g)`} inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        ))}
      </Box>
      <AlsoAddPicker state={also} />
      <Button variant="contained" onClick={() => void add()} sx={{ minHeight: 48 }}>
        {also.targets.length > 1 ? `Add to ${also.targets.length} meals` : 'Add'}
      </Button>
    </Stack>
  );
}

function MealPrepStep({ day, meal }: { day: string; meal: MealSlot }) {
  const food = useFood();
  const { data, addEntry } = useNutrition();
  const toast = useSnackbar();
  const linked = new Set(data!.entries.filter((e) => e.meal_log_id).map((e) => e.meal_log_id));
  const meals = new Map(food.data.meals.map((m) => [m.id, m]));
  const deliveries = food.data.logs.filter((l) => l.log_date === day && l.kind === 'consumed' && !l.deleted_at);

  const add = async (logId: string, mealId: string) => {
    const m = meals.get(mealId);
    if (!m) return;
    const snap = mealPrepSnapshot(m);
    try {
      await addEntry({ ...snap, day, meal, food_id: null, meal_log_id: logId, source: 'meal_prep', quantity: 1, unit: 'serving', grams: null, verification: 'user' });
      toast(`✅ ${m.name} added from meal prep`);
    } catch (e) {
      toast(/duplicate|food_log_one_per_delivery/.test(String(e)) ? 'That delivery is already in your log.' : `Not saved: ${e instanceof Error ? e.message : 'error'}`, { severity: 'error' });
    }
  };

  if (deliveries.length === 0) {
    return <Alert severity="info">No meal-prep deliveries logged for this day.</Alert>;
  }
  return (
    <Stack spacing={1}>
      <Typography variant="body2" color="text.secondary">
        Deliveries aren’t counted as eaten until you add them here. Each can be added once.
      </Typography>
      {deliveries.map((l) => {
        const m = meals.get(l.meal_id);
        const done = linked.has(l.id);
        return (
          <Box key={l.id} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.25, borderRadius: 1, border: 1, borderColor: 'divider' }}>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }} noWrap>
                {m?.name ?? 'Unknown meal'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {m ? `${Math.round(m.calories)} kcal · P ${m.protein} · C ${m.carbs} · F ${m.fat}` : ''}
              </Typography>
            </Box>
            {done ? <Chip size="small" color="success" label="In log" /> : <Button variant="outlined" size="small" onClick={() => void add(l.id, l.meal_id)}>Add</Button>}
          </Box>
        );
      })}
    </Stack>
  );
}
