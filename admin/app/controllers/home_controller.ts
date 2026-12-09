import { SystemService } from '#services/system_service'
import { inject } from '@adonisjs/core'
import type { HttpContext } from '@adonisjs/core/http'
import KVStore from '#models/kv_store'
import { SERVICE_NAMES } from '../../constants/service_names.js'

@inject()
export default class HomeController {
    constructor(
        private systemService: SystemService,
    ) { }

    async index({ response }: HttpContext) {
        // A fresh install opens first-run setup; afterwards / is the Dashboard.
        // Installs that already have the AI engine never get sent back to setup.
        const [setupDone, services] = await Promise.all([
            KVStore.getValue('ui.hasVisitedEasySetup'),
            this.systemService.getServices({ installedOnly: true }),
        ])
        const aiInstalled = services.some((s) => s.service_name === SERVICE_NAMES.OLLAMA)
        if (!setupDone && !aiInstalled) {
            return response.redirect().toPath('/setup')
        }
        return response.redirect().toPath('/home');
    }

    async home({ inertia }: HttpContext) {
        const services = await this.systemService.getServices({ installedOnly: true });
        return inertia.render('home', {
            system: {
                services
            },
        })
    }
}
