export const ALL = 'scope:all';
export const UNFILED = 'scope:unfiled';
export const VIEWS = [['folders', 'Custom folders'], ['tags', 'Tags as folders'], ['default', 'Default list']];
export const SORTS = [['az', 'Name (A–Z)'], ['za', 'Name (Z–A)'], ['newest', 'Newest'], ['oldest', 'Oldest']];
export const NAME_LIMIT = 60;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const byName = (a, b) => collator.compare(a.name, b.name) || a.name.localeCompare(b.name);

export function readPreferences(saved) {
    const folders = [];
    const folderIds = new Set();
    for (const folder of Array.isArray(saved?.folders) ? saved.folders : []) {
        if (typeof folder?.id !== 'string' || !folder.id.startsWith('folder:') || folderIds.has(folder.id)) continue;
        if (typeof folder.name !== 'string' || !folder.name.trim()) continue;
        folderIds.add(folder.id);
        folders.push({ id: folder.id, name: folder.name.trim() });
    }
    const assignments = new Map(Object.entries(saved?.assignments ?? {}).filter(([avatar, id]) => avatar && folderIds.has(id)));
    const view = VIEWS.some(([value]) => value === saved?.view) ? saved.view : 'folders';
    const sort = SORTS.some(([value]) => value === saved?.sort) ? saved.sort : 'az';
    return { folders, assignments, view, sort };
}

export function folderNameError(name, folders, exceptId) {
    if (!name) return 'Enter a folder name.';
    if (name.length > NAME_LIMIT) return `Use ${NAME_LIMIT} characters or fewer.`;
    const key = searchKey(name);
    if (key === 'all cards' || key === 'unfiled') return 'Choose a different folder name.';
    if (folders.some(folder => folder.id !== exceptId && searchKey(folder.name) === key)) {
        return 'A folder with that name already exists.';
    }
    return '';
}

function searchKey(value) {
    return value.normalize('NFD').replace(/\p{M}+/gu, '').toLocaleLowerCase();
}

function timestamp(value) {
    if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) {
        const number = Number(value);
        return number > 0 && number <= 8.64e15 ? number : null;
    }
    if (typeof value !== 'string') return null;
    const legacy = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s*@\s*(\d{1,2})h\s*(\d{1,2})m\s*(\d{1,2})s(?:\s*(\d{1,3})ms)?$/i);
    if (legacy) {
        const [, year, month, day, hour, minute, second, ms = '0'] = legacy;
        const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
        const time = `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:${second.padStart(2, '0')}.${ms.padStart(3, '0')}`;
        value = `${date}T${time}Z`;
    }
    const parsed = Date.parse(value.replace(/(\d)(am|pm)$/i, '$1 $2'));
    return Number.isFinite(parsed) ? parsed : null;
}

export function readLibrary(context) {
    const tagsById = new Map();
    for (const tag of context.tags ?? []) {
        if (tag?.id == null || typeof tag.name !== 'string' || !tag.name.trim()) continue;
        tagsById.set(String(tag.id), { id: `tag:${tag.id}`, name: tag.name });
    }

    const tagCounts = new Map();
    const cards = [];
    let untagged = 0;
    for (const character of context.characters ?? []) {
        const avatar = character?.avatar;
        if (typeof avatar !== 'string' || !avatar || avatar === 'none') continue;
        const assignedTags = Array.isArray(context.tagMap?.[avatar]) ? context.tagMap[avatar] : [];
        const tags = [...new Set(assignedTags.map(String))].map(id => tagsById.get(id)).filter(Boolean).sort(byName);
        for (const { id } of tags) tagCounts.set(id, (tagCounts.get(id) ?? 0) + 1);
        if (!tags.length) untagged++;

        const name = (typeof character.name === 'string' && character.name.trim()) || avatar;
        cards.push({
            avatar,
            name,
            date: timestamp(character.create_date) ?? timestamp(character.date_added),
            favorite: [character.fav, character.data?.extensions?.fav].some(value => value === true || value === 'true'),
            tags,
            search: tags.reduce((key, tag) => `${key} ${searchKey(tag.name)}`, searchKey(name)),
        });
    }

    const tagFolders = [...tagsById.values()].filter(tag => tagCounts.has(tag.id)).sort(byName);
    return { cards, tagFolders, tagCounts, untagged, currentAvatar: context.characters?.[context.characterId]?.avatar };
}

export function filterCards(cards, { view, scope, assignments, query, favoritesOnly, sort }) {
    const terms = searchKey(query.trim()).split(/\s+/).filter(Boolean);
    const filtered = cards.filter(card => {
        if (scope !== ALL) {
            if (view === 'tags') {
                const inFolder = scope === UNFILED ? !card.tags.length : card.tags.some(tag => tag.id === scope);
                if (!inFolder) return false;
            } else if ((assignments.get(card.avatar) ?? UNFILED) !== scope) {
                return false;
            }
        }
        return (!favoritesOnly || card.favorite) && terms.every(term => card.search.includes(term));
    });

    const byCardName = (a, b) => byName(a, b) || a.avatar.localeCompare(b.avatar);
    return filtered.sort((a, b) => {
        if (sort === 'za') return -byCardName(a, b);
        if (sort === 'az') return byCardName(a, b);
        if (a.date === b.date) return byCardName(a, b);
        if (a.date === null) return 1;
        if (b.date === null) return -1;
        return sort === 'oldest' ? a.date - b.date : b.date - a.date;
    });
}
