// 项目列表，页头切换项目时用
import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useProjectStore = defineStore('project',()=> {

    // 项目列表
    const projectList = ref([])

    // 保存项目列表
    const setProjectList = (list) => {
        projectList.value = list
    }
    return {
        projectList,
        setProjectList
    }
})