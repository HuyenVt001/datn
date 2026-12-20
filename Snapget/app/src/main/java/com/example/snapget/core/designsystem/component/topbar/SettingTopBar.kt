package com.example.snapget.core.designsystem.component.topbar

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.runtime.Composable
import androidx.compose.ui.tooling.preview.Preview
import androidx.navigation.NavController
import androidx.navigation.compose.rememberNavController
import com.example.snapget.core.designsystem.component.common.CommonTopBar

@Composable
fun SettingScreenTopBar(navController: NavController) {
    CommonTopBar(
        navController = navController,
        title = "Settings",
        startIcon = Icons.AutoMirrored.Outlined.ArrowBack,
        onStartIconClick = { navController.popBackStack() },
    )
}

@Preview(showBackground = true)
@Composable
fun ListSettingTopBarPreview() {
    SettingScreenTopBar(navController = rememberNavController())
}
