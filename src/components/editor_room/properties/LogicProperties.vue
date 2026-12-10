<script setup lang="ts">
import GroupList, {type iGroupChangedProps} from '@/components/common/GroupList.vue';

import { computed } from 'vue';
import { checkNameCollisions } from '../Properties.vue';
import { useGameDataStore } from '@/stores/GameData';
import { useI18nStore } from '@/stores/I18n';
import type Core from '@/core';

const { t } = useI18nStore();
const gameDataStore = useGameDataStore();

const props = defineProps<{
    selectedLogic: Core.Instance_Logic;
    selectedRoom: Core.Room;
}>();

const emit = defineEmits<{
    instPropSet: [Partial<Core.Instance_Logic>],
    instGroupChanged: [iGroupChangedProps],
}>();

const logicName = computed(()=>{
    const logicScript = gameDataStore.getAllLogic.find(l => l.id == props.selectedLogic.logicId);
    return logicScript?.name;
});

function setInstProp(propObj: Partial<Core.Instance_Logic>): void {
    emit('instPropSet', propObj);
}

function setInstanceName(newName: string): void {
    const instanceList = props.selectedRoom.instances;
    newName = checkNameCollisions(props.selectedLogic.id, newName, instanceList, t('room_editor.duplicate_name_suffix'));

    setInstProp({name: newName});
}
</script>

<template>
    <div class="propContents">
        <div class="heading">{{ t('room_editor.logic_properties_heading') }}</div>
        <div class="info" style="margin: var(--margin); margin-left: 0px;">
            <div>{{ t('room_editor.logic_type') }}:</div>
            <div>{{logicName}}</div>
        </div>
        <div class="control">
            <label for="name">{{t('room_editor.instance_name')}}:</label>
            <input id="name" type="text" :value="selectedLogic.name" v-tooltip="t('room_editor.tt_inst_name')" :placeholder="logicName"
                @change="setInstanceName(($event.target as HTMLInputElement).value)" v-input-active/>
        </div>
        <GroupList
            :editList="selectedLogic.groups"
            @groupChanged="emit('instGroupChanged', $event)"/>
    </div>
</template>

<style scoped>
@import '@/components/common/formStyles.css';
</style>
